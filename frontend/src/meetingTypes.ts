import type {
  CreateOwnerMeetingType,
  OwnerMeetingType,
  PublicMeetingType,
  UpdateOwnerMeetingType,
} from './client/generated/types.gen'

export type MeetingType = PublicMeetingType
export type { OwnerMeetingType }
export type OwnerMeetingTypeInput = CreateOwnerMeetingType
export type OwnerMeetingTypeUpdate = UpdateOwnerMeetingType
