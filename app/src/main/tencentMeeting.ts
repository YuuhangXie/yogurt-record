import type { Helper } from './calendar'

export const TENCENT_MEETING = 'Tencent Meeting'
export const TENCENT_ROOM_KEY = 'room:tencent-meeting'

// Tencent's meeting toolbar has a leave/end control and in-call controls. The lobby,
// preview and waiting room may have one of these, but they don't have both.
const leave = [
  '离开会议', '结束会议', '退出会议', '离开', '结束',
  '離開會議', '結束會議', '退出會議', '離開', '結束',
  'leave meeting', 'end meeting', 'leave', 'end',
]
const inCall = [
  '共享屏幕', '停止共享', '结束共享', '暂停共享', '管理成员', '成员',
  '參與者', '成員', '管理成員', '共享螢幕', '結束共享', '暫停共享',
  'share screen', 'stop sharing', 'pause sharing', 'participants', 'manage participants',
]

/** Only an explicit observation of no meeting can clear a previously seen room. */
export async function readTencentRoom(helper: Helper): Promise<boolean | undefined> {
  try {
    const result = await helper(['tencent-room', leave.join('|'), inCall.join('|')]) as { inMeeting?: unknown } | null
    return typeof result?.inMeeting === 'boolean' ? result.inMeeting : undefined
  } catch { return undefined }
}
