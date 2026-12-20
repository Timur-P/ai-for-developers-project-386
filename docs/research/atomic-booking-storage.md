# Механизмы атомарного хранения бронирований

Research-тикет: [#9](https://github.com/Timur-P/ai-for-developers-project-386/issues/9). Дата исследования: 2026-12-20.

Документ сопоставляет варианты и их гарантии; выбор хранилища и схемы остаётся открытым решением. В текущем `package.json` и lockfile драйвер хранилища ещё не выбран. Проверки выполнялись на реальных PostgreSQL 18.7, MySQL 8.4.13/InnoDB и SQLite 3.50.4 из Node.js 22.20.0.

## Краткий результат

- Обычная последовательность `SELECT overlap` → `INSERT` не атомарна сама по себе. В эксперименте две транзакции PostgreSQL на `READ COMMITTED` и две транзакции MySQL на `REPEATABLE READ` одновременно увидели отсутствие пересечений и обе вставили строки.
- PostgreSQL может выразить правило непересечения непосредственно ограничением `EXCLUDE USING gist (slot WITH &&)`. Оно защищает все пути записи и работает на стандартном `READ COMMITTED`; конкурирующая вставка ждёт и затем получает `exclusion_violation` (`SQLSTATE 23P01`).
- Альтернатива в PostgreSQL — `SERIALIZABLE` для всей транзакции проверки и вставки. Это требует повторения всей транзакции после `40001`; `REPEATABLE READ` такой гарантии не даёт.
- В MySQL/InnoDB нет аналогичного декларативного range-exclusion constraint. Надёжный протокол — блокировать стабильную родительскую строку календаря через `SELECT ... FOR UPDATE`, затем в той же транзакции проверить пересечение и вставить. Это сериализует записи одного календаря и не защищает от кода, который обходит протокол.
- SQLite сериализует писателей. `BEGIN IMMEDIATE` берёт право на запись до проверки; после ожидания блокировки вторая транзакция повторно читает уже изменённое состояние и отклоняет пересечение. Нужны обработка `SQLITE_BUSY`, таймаут и учёт синхронного API `node:sqlite`.
- Во всех вариантах интервал удобно определять как полуоткрытый `[starts_at, ends_at)`: пересечение — `existing.starts_at < new.ends_at AND existing.ends_at > new.starts_at`; интервалы `[10:00, 11:00)` и `[11:00, 12:00)` не пересекаются. Для PostgreSQL это непосредственно семантика `tstzrange(..., '[)')` и оператора `&&` ([Range Types](https://www.postgresql.org/docs/current/rangetypes.html)).

## Сравнение механизмов

| Хранилище и механизм                    | Что делает операцию атомарной                                  | Изоляция и ошибки                                                                                 | Основные границы                                                                                  |
| --------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| PostgreSQL `EXCLUDE`                    | Индексное ограничение само проверяет каждую вставку/изменение  | Достаточно `READ COMMITTED`; конфликт `23P01`                                                     | Тип range и GiST; `btree_gist` для области вроде `owner_id`                                       |
| PostgreSQL `SERIALIZABLE`               | SSI обнаруживает опасные read/write-зависимости                | Один из участников может получить `40001`; обязателен retry всей транзакции                       | Накладные расходы на отслеживание и повторы; план запроса влияет на гранулярность predicate locks |
| PostgreSQL `FOR UPDATE` / advisory lock | Все писатели сначала захватывают общий lock                    | Lock держится до конца транзакции; возможны ожидания и deadlock `40P01`                           | Дисциплина всех путей записи; сериализация по владельцу/ключу                                     |
| MySQL/InnoDB parent row `FOR UPDATE`    | Все писатели захватывают строку календаря перед check + insert | Работает на `READ COMMITTED` и `REPEATABLE READ`; retry deadlock `1213`, обработка timeout `1205` | Нет декларативной защиты от обхода; сериализация записей календаря                                |
| SQLite `BEGIN IMMEDIATE`                | Один writer удерживает транзакцию вокруг check + insert        | SQLite сериализует writers; `SQLITE_BUSY` при невозможности получить lock                         | Один writer на базу; sync API Node может блокировать event loop; ограничения WAL и версии SQLite  |

## 1. Общие требования к реализации

### Проверка и запись должны быть одной единицей работы

Предварительный `SELECT` полезен для отображения свободных слотов, но не доказывает, что время останется свободным к моменту записи. Нужна одна из трёх форм защиты:

1. ограничение самой базы, которое атомарно отклоняет конфликтующий `INSERT`;
2. транзакция с уровнем изоляции, который обнаруживает конфликт до успешного `COMMIT`;
3. общий блокируемый объект, который каждый writer захватывает до проверки.

Все SQL-команды транзакции должны идти через одно соединение. Например, `node-postgres` прямо предупреждает, что нельзя выполнять `BEGIN` и последующие команды через независимые `pool.query()`, потому что транзакция принадлежит конкретному client ([node-postgres: Transactions](https://node-postgres.com/features/transactions)). Тот же принцип применим к другим драйверам.

Mutex в памяти одного Fastify-процесса не покрывает несколько экземпляров приложения. Node cluster состоит из отдельных worker-процессов, а документация предостерегает от зависимости от in-memory state для состояния, общего между ними ([Node.js 22: Cluster](https://nodejs.org/docs/latest-v22.x/api/cluster.html)). Даже один процесс не заменяет ограничение базы для прямых SQL-записей или других приложений.

### Целостность одной строки отдельно от непересечения строк

Для пары колонок во всех трёх СУБД нужны как минимум `NOT NULL` и `CHECK (starts_at < ends_at)`. Этот `CHECK` не выражает условие «нет другой пересекающейся строки». В PostgreSQL документация отдельно запрещает полагаться на `CHECK`, читающий другие строки, и направляет к `UNIQUE`, `EXCLUDE` или `FOREIGN KEY` для cross-row правил ([PostgreSQL: Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)). В MySQL `CHECK` запрещает подзапросы и ссылки на другие таблицы ([MySQL 8.4: CHECK Constraints](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html)).

Операция должна быть короткой транзакцией без HTTP-запросов, ожидания пользователя или другой внешней работы между lock/check и `COMMIT`. При ошибке нужен `ROLLBACK`; retry повторяет проверку и все решения по новым данным, а не только последний `INSERT`.

## 2. PostgreSQL

### Вариант A: `tstzrange` + exclusion constraint

Схема для текущей модели с одним владельцем:

```sql
CREATE TABLE bookings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slot tstzrange NOT NULL,
  CONSTRAINT valid_slot CHECK (
    NOT isempty(slot)
    AND lower(slot) IS NOT NULL
    AND upper(slot) IS NOT NULL
  ),
  CONSTRAINT no_overlap EXCLUDE USING gist (slot WITH &&)
);
```

`EXCLUDE` автоматически создаёт указанный индекс и требует, чтобы хотя бы одно сравнение любой пары строк было false или null; для диапазонов документация приводит именно `EXCLUDE USING GIST (during WITH &&)` ([Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html), [Range Types: Constraints on Ranges](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT)). `tstzrange` хранит диапазон `timestamp with time zone`; `[)` оставляет общую границу свободной ([Range Types](https://www.postgresql.org/docs/current/rangetypes.html)).

Проверка `NOT isempty(slot)` обязательна: выражение `lower(slot) < upper(slot)` для `empty` даёт `NULL`, а PostgreSQL считает `CHECK` выполненным при `TRUE` или `UNKNOWN`. Отдельные проверки `lower/upper IS NOT NULL` исключают бесконечные границы ([Constraints: Check](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS)).

Если позднее понадобится независимое пересечение для каждого ресурса, ограничение принимает вид:

```sql
CREATE EXTENSION btree_gist;
-- EXCLUDE USING gist (owner_id WITH =, slot WITH &&)
```

`btree_gist` добавляет GiST operator classes для скалярных типов и документирует составной пример «комната + диапазон» ([PostgreSQL: btree_gist](https://www.postgresql.org/docs/current/btree-gist.html)). В модели одного владельца скалярная часть не требуется.

Запись может быть одним `INSERT`; предварительный `SELECT` не нужен для безопасности. Приложение различает занятое время по `SQLSTATE 23P01` (`exclusion_violation`) ([PostgreSQL: Error Codes](https://www.postgresql.org/docs/current/errcodes-appendix.html)). `INSERT ... ON CONFLICT DO NOTHING` также поддерживает exclusion violations; без `conflict_target` он обрабатывает все применимые unique/exclusion conflicts, поэтому результат без возвращённой строки нужно корректно отображать в доменный конфликт. `ON CONFLICT DO UPDATE` не поддерживает exclusion constraint как arbiter ([PostgreSQL: INSERT](https://www.postgresql.org/docs/current/sql-insert.html)).

**Изоляция.** `READ COMMITTED` — уровень PostgreSQL по умолчанию ([Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html)). Эксперимент ниже подтверждает, что второй параллельный `INSERT` ждал первый и после его `COMMIT` получил `23P01`; приложению не нужно повышать изоляцию ради этого ограничения. Конфликтующий интервал — устойчивое бизнес-состояние, поэтому без изменения запроса повтор того же `INSERT` снова даст конфликт.

### Вариант B: check + insert на `SERIALIZABLE`

```sql
BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT id
FROM bookings
WHERE starts_at < :new_end AND ends_at > :new_start;
-- Если строк нет:
INSERT INTO bookings(starts_at, ends_at) VALUES (:new_start, :new_end);
COMMIT;
```

PostgreSQL Serializable Snapshot Isolation отслеживает predicate locks: они не блокируют конкурирующие транзакции, а обнаруживают зависимости и отменяют транзакцию, если успешный набор commit не эквивалентен последовательному выполнению ([Transaction Isolation: Serializable](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-SERIALIZABLE)). В эксперименте обе транзакции прочитали `0`, но только одна committed; другая получила `could not serialize access due to read/write dependencies among transactions`.

`40001` требует повторить **всю** транзакцию; `40P01` обозначает deadlock и также может требовать retry. Нельзя использовать данные, прочитанные транзакцией, которая затем abort ([Serialization Failure Handling](https://www.postgresql.org/docs/current/mvcc-serialization-failure-handling.html)). Sequential scan создаёт relation-level predicate lock и может увеличивать число ложных serialization failures; индекс для overlap-запроса и ограничение размера пула влияют на частоту повторов ([Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html)).

`REPEATABLE READ` не является заменой: документация разрешает serialization anomalies и предупреждает, что бизнес-правила на этом уровне требуют тщательных explicit locks ([Transaction Isolation: Repeatable Read](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-REPEATABLE-READ)).

### Вариант C: явная блокировка

Можно завести строку календаря и выполнять `SELECT ... FROM calendars WHERE id = :id FOR UPDATE`, затем overlap check и insert. `FOR UPDATE` мешает другой транзакции заблокировать/изменить ту же строку до конца текущей транзакции ([Explicit Locking: Row-Level Locks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS)). Альтернатива без родительской строки — transaction-level advisory lock по ключу владельца; он автоматически освобождается в конце транзакции, но база не заставляет writers использовать его ([Explicit Locking: Advisory Locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)).

Оба подхода сериализуют writers на выбранном ключе и защищают только участников протокола. Несколько ресурсов нужно блокировать в едином порядке; deadlock возможен даже с row locks ([Explicit Locking: Deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-DEADLOCKS)). `lock_timeout` по умолчанию выключен (`0`), его можно задавать на сессию/транзакцию, чтобы ограничить ожидание ([PostgreSQL: Client Connection Defaults](https://www.postgresql.org/docs/current/runtime-config-client.html#GUC-LOCK-TIMEOUT)).

## 3. MySQL 8.4 / InnoDB

### Родительская строка + `FOR UPDATE`

Для одного владельца нужна стабильная строка `calendars(id = 1)` и FK из bookings:

```sql
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;

SELECT id FROM calendars WHERE id = 1 FOR UPDATE;

SELECT id
FROM bookings
WHERE calendar_id = 1
  AND starts_at < :new_end
  AND ends_at > :new_start
FOR UPDATE;

-- Если пересечений нет:
INSERT INTO bookings(calendar_id, starts_at, ends_at)
VALUES (1, :new_start, :new_end);
COMMIT;
```

`FOR UPDATE` устанавливает exclusive locks на найденные index records, читает последние доступные данные и удерживает locks до commit/rollback. Обычный `SELECT` такой защиты не даёт ([InnoDB Locking Reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)). После освобождения parent lock следующий writer выполняет новый current read и видит committed booking.

Этот протокол не зависит от gap locks: сериализацию обеспечивает существующая родительская строка, поэтому его можно применять и на `READ COMMITTED`, и на `REPEATABLE READ`. Плата — одновременная запись только одного booking для календаря. Все вставки и изменения интервалов должны использовать один протокол. Прямой `INSERT` в эксперименте успешно создал пересечение: `CHECK (starts_at < ends_at)` контролирует только новую строку.

### Gap/next-key locks и `SERIALIZABLE`

На уровне `REPEATABLE READ`, который является default для InnoDB, locking range scan использует gap/next-key locks и может запретить phantom inserts в заблокированные промежутки. На `READ COMMITTED` gap locks для обычных locking reads отключены, кроме FK и duplicate-key проверок ([InnoDB Transaction Isolation Levels](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html), [Phantom Rows](https://dev.mysql.com/doc/refman/8.4/en/innodb-next-key-locking.html)). Поэтому вариант, который полагается непосредственно на «блокировку отсутствующего интервала», требует контроля уровня изоляции, индекса и фактического плана сканирования; широкий range scan способен заблокировать больше, чем потенциальные пересечения.

На `SERIALIZABLE` InnoDB превращает обычные `SELECT` в `SELECT ... FOR SHARE`, если autocommit выключен ([Transaction Isolation Levels](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html)). Два shared read с последующим upgrade для записи могут завершиться deadlock; это не устраняет обработку повторов.

InnoDB обнаруживает deadlocks и откатывает одну транзакцию. Официальное руководство требует быть готовым повторить транзакцию, рекомендует короткие транзакции и единый порядок locks ([How to Minimize and Handle Deadlocks](https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlocks-handling.html)). Ошибка deadlock — `1213` / SQLSTATE `40001`, lock wait timeout — `1205` / `HY000` ([MySQL 8.4 Server Error Reference](https://dev.mysql.com/doc/mysql-errors/8.4/en/server-error-reference.html)). `innodb_lock_wait_timeout` по умолчанию равен 50 секундам и настраивается глобально или для сессии ([InnoDB Parameters](https://dev.mysql.com/doc/refman/8.4/en/innodb-parameters.html#sysvar_innodb_lock_wait_timeout)). Retry должен заново выполнить parent lock и overlap check.

## 4. SQLite через Node.js 22

### `BEGIN IMMEDIATE` вокруг проверки и записи

```sql
PRAGMA busy_timeout = 2000; -- значение является параметром эксплуатации
BEGIN IMMEDIATE;

SELECT id
FROM bookings
WHERE starts_at < :new_end AND ends_at > :new_start;

-- Если пересечений нет:
INSERT INTO bookings(starts_at, ends_at) VALUES (:new_start, :new_end);
COMMIT;
```

SQLite допускает много readers, но только один write transaction. Обычный `BEGIN` является `DEFERRED`: после начального `SELECT` попытка upgrade read transaction до write может получить `SQLITE_BUSY`. `BEGIN IMMEDIATE` сразу начинает write transaction и не даёт другому writer вмешаться между проверкой и вставкой ([SQLite: Transactions](https://sqlite.org/lang_transaction.html)).

При стандартном `PRAGMA read_uncommitted = OFF` SQLite описывает свои транзакции как serializable: изоляция достигается фактической сериализацией writers. В WAL readers видят стабильный snapshot, а попытка старого reader перейти к записи после чужого commit даёт `SQLITE_BUSY_SNAPSHOT`; документация рекомендует `BEGIN IMMEDIATE`, когда транзакция заранее знает, что будет писать ([SQLite: Isolation](https://sqlite.org/isolation.html)).

`busy_timeout` повторно ожидает lock до накопления указанного времени, затем возвращает `SQLITE_BUSY` ([sqlite3_busy_timeout](https://sqlite.org/c3ref/busy_timeout.html)). Это временная ошибка доступа к writer lock, а не доказательство пересечения. Retry повторяет всю операцию с новым чтением; занятое время после успешного lock — обычный доменный конфликт. Нужен ограниченный retry/backoff и отдельная обработка ошибок.

Для одиночной записи также возможен один statement `INSERT ... SELECT ... WHERE NOT EXISTS(overlap)` с проверкой `changes`: statement сам является транзакцией, а SQLite допускает только одного writer. Если в той же бизнес-операции есть другие записи, всё равно нужна явная транзакция. Этот вариант требует отдельного race-теста и единого протокола для всех writers.

### WAL и ограничения Node.js

WAL разрешает readers работать параллельно с writer, но writers всё равно остаются по одному. Все процессы WAL-базы должны находиться на одном host; WAL не работает через network filesystem ([SQLite: Write-Ahead Logging](https://sqlite.org/wal.html)). Режим журнала влияет на конкурентность чтения, но не отменяет необходимость `BEGIN IMMEDIATE` для read-then-write.

`node:sqlite` доступен с Node 22.5, а все методы `DatabaseSync` синхронны ([Node.js 22: SQLite](https://nodejs.org/docs/latest-v22.x/api/sqlite.html)). Ожидание busy timeout или длительная транзакция в таком API блокирует выполнение JavaScript в этом потоке. В проверяемом Node 22.20.0 модуль также вывел `ExperimentalWarning: SQLite is an experimental feature`.

Отдельный эксплуатационный факт: в Docker-образе `node:22.20.0-bookworm-slim` команда `node -p 'process.versions.sqlite'` вернула `3.50.4`. Официальная документация SQLite описывает редкий WAL-reset bug во всех версиях 3.7.0–3.51.2; исправление — 3.51.3, а также backports 3.44.6 и 3.50.7. Bug затрагивает несколько соединений, одновременно выполняющих write/checkpoint в WAL ([WAL: The WAL-Reset Bug](https://sqlite.org/wal.html#thewalresetbug)). Следовательно, версия `process.versions.sqlite` и режим журнала являются частью проверки конкретного Node 22.20.0 deployment. В эксперименте атомарность гонки не проверяла и не исключала этот редкий сценарий повреждения WAL.

## 5. Что проверено на реальных хранилищах

Проверки выполнялись 2026-12-20 в одноразовых контейнерах; код приложения и зависимости репозитория не менялись.

### Метод

Для каждой гонки использовались **два независимых соединения**, а не последовательные statements на одном соединении. В негативном сценарии оба клиента сначала читали отсутствие пересечения; пауза удерживала транзакции открытыми до записей. В сценарии PostgreSQL `EXCLUDE` первый клиент удерживал незавершённый `INSERT`, второй начинал конфликтующий `INSERT`. В сценариях с lock второй клиент стартовал примерно через 200 мс, пока первый держал lock около 1 секунды.

### Наблюдаемые результаты

| Проверка                                                             | Результат                                                                                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| PostgreSQL 18.7, `READ COMMITTED`, обычный check + insert без защиты | Оба клиента прочитали `0`; оба committed; итог `2` пересекающиеся строки                                                             |
| PostgreSQL 18.7, `EXCLUDE(slot WITH &&)`                             | Первый `INSERT` committed; второй получил `conflicting key value violates exclusion constraint "no_overlap"`; итог `1`               |
| PostgreSQL 18.7, `SERIALIZABLE`, check + insert                      | Оба прочитали `0`; один committed, другой получил serialization error; итог `1`                                                      |
| PostgreSQL, границы                                                  | `[10:00,11:00)` и `[11:00,12:00)` обе вставлены; пересекающий `[10:30,11:30)` отклонён; `empty` после исправленного `CHECK` отклонён |
| MySQL 8.4.13, default `REPEATABLE READ`, обычный check + insert      | Оба прочитали `0`; обе строки вставлены; итог `2`                                                                                    |
| MySQL 8.4.13, parent row `FOR UPDATE`                                | Второй writer ждал; после lock увидел занятость; conditional insert первого/второго дал `1`/`0`; итог `1`                            |
| MySQL, прямой insert в обход parent lock                             | Пересекающаяся строка добавлена; итог временно стал `2`                                                                              |
| MySQL, `CHECK`                                                       | Нулевой интервал отклонён ошибкой `3819 (HY000), Check constraint 'valid_slot' is violated`                                          |
| Node 22.20.0, SQLite 3.50.4, WAL, `BEGIN IMMEDIATE`, два процесса    | `worker start=100 changes=1`, `worker start=150 changes=0`, `rowsAfterRace=1`                                                        |
| SQLite, границы                                                      | Соседний `[200,300)` добавился; `starts_at = ends_at` вызвал исключение CHECK                                                        |

Это функциональные race-проверки механизмов, а не нагрузочный benchmark и не доказательство производительности.

## 6. Как оформить проверку после выбора варианта

### Обязательная integration-матрица

Тесты должны запускаться против той же СУБД, major-версии и значимых настроек, что production. In-memory mock не проверяет lock/isolation semantics.

1. **Параллельное одинаковое время:** два независимых клиента/процесса, одинаковый `[s,e)`; ровно одна строка, один успех, один доменный конфликт после необходимых retry.
2. **Частичное пересечение:** `[10:00,11:00)` против `[10:30,11:30)`; также вложенный и покрывающий интервалы; итог одна строка.
3. **Соседние интервалы:** `[10:00,11:00)` и `[11:00,12:00)` оба успешны.
4. **Непересекающиеся параллельные запросы:** оба успешны; проверка выявляет чрезмерную сериализацию только как задержку, но не теряет строки.
5. **Невалидные интервалы:** `start = end`, `start > end`, `NULL`, бесконечные границы для PostgreSQL отклоняются.
6. **Обновление существующего booking:** конкурирующие изменения интервалов подчиняются тому же правилу, не только `INSERT`.
7. **Откат:** ошибка после booking, но до `COMMIT`, не оставляет booking или связанные частичные записи.
8. **Временные ошибки:** принудительно создать `40001`/deadlock/lock timeout или `SQLITE_BUSY`; retry заново проверяет состояние и ограничен числом попыток.
9. **Обход протокола:** для lock-based вариантов прямой insert демонстрирует границу гарантии; доступ на запись сторонних путей должен учитываться отдельным эксплуатационным решением.
10. **HTTP end-to-end:** после реализации Fastify отправить два реальных параллельных запроса через отдельные соединения и проверить одновременно ответы и содержимое базы.

### Детерминированная синхронизация

Нужен barrier в тестовом коде: для незащищённого и `SERIALIZABLE` сценариев оба overlap read завершаются до освобождения barrier на insert. Для lock-based сценария первый клиент сообщает, что lock получен, второй запускается и тест проверяет ожидание, затем отпускает первый. Случайный `Promise.all` без синхронизации может пройти даже при ошибочной реализации.

Полезен negative control: временно убрать механизм защиты и убедиться, что PostgreSQL/MySQL-сценарий действительно создаёт две строки. Иначе тест может быть зелёным просто потому, что гонка не возникла. Многократные повторы полезны, но не заменяют barrier.

### Фиксируемая конфигурация

- PostgreSQL: `SELECT version(); SHOW transaction_isolation; SHOW lock_timeout;`, фактический constraint/index через `\d bookings`.
- MySQL: `SELECT version(); SELECT @@transaction_isolation, @@innodb_lock_wait_timeout; SHOW CREATE TABLE bookings; EXPLAIN` для locking query.
- SQLite: `PRAGMA journal_mode; PRAGMA busy_timeout; PRAGMA foreign_keys;`, `process.version`, `process.versions.sqlite`; файловая база и отдельные процессы, а не два независимых `:memory:`.
- Для всех: число соединений пула, реальное число экземпляров Fastify, filesystem/host для SQLite, таймауты и логика retry.

## Открытые решения для следующего тикета

- Требуется ли декларативная защита от любых writers (PostgreSQL `EXCLUDE`) или достаточен общий протокол приложения с parent/SQLite lock.
- Допустимая сериализация записей одного владельца и ожидаемая задержка при конкуренции.
- Число экземпляров и hosts приложения, требования к развёртыванию и эксплуатации выбранной СУБД.
- Единая политика mapping ошибок: устойчивый конфликт интервала отдельно от временных serialization/deadlock/busy/timeout ошибок.
- Для SQLite: допустимость синхронного `node:sqlite`, выбор WAL/rollback journal и версия SQLite с учётом WAL-reset bug.

Эти пункты являются критериями выбора, а не принятым решением по хранилищу.
