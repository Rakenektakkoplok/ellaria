export type GroupMember = {
  id: string
  username: string
  displayName?: string | null
  avatar?: string | null
  role?: string
  isOwner?: boolean
}
export type GroupInfo = {
  id: string
  groupName: string | null
  createdById?: string | null
  members: GroupMember[]
  memberCount: number
}
