import { Button, Card, Space } from 'antd'
import { client } from './client'

export default function App() {
  return (
    <Card title="Календарь звонков">
      <Space>
        <Button
          onClick={async () => {
            const { data, error } = await client.GET('/api/health')
            if (error) {
              console.error('API error', error)
              return
            }
            console.log('API health:', data)
          }}
        >
          Проверить API
        </Button>
      </Space>
    </Card>
  )
}