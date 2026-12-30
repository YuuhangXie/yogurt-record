import { t } from '../shared/i18n'
import type { Helper } from './calendar'

export const TENCENT_MEETING = 'Tencent Meeting'
export const TENCENT_ROOM_KEY = 'room:tencent-meeting'

// Tencent's meeting toolbar has a leave/end control and in-call controls. The lobby,
// preview and waiting room may have one of these, but they don't have both.
const leave = [
  '离开会议', '结束会议', '退出会议', '离开', '结束',
  '離開會議', '結束會議', '退出會議', '離開', '結束',
  '挂断', '掛斷', '结束通话', '結束通話', 'hang up', 'end call',
  'leave meeting', 'end meeting', 'leave', 'end',
]
const inCall = [
  '共享屏幕', '停止共享', '结束共享', '暂停共享', '管理成员', '成员',
  '參與者', '成員', '管理成員', '共享螢幕', '結束共享', '暫停共享',
  '共享窗口', '参会人', '参会成员', '分享屏幕', '分享螢幕',
  'share screen', 'stop sharing', 'pause sharing', 'participants', 'manage participants',
]

export const isOfficeCall = (app: string | null) => app !== null && ['Feishu', 'Lark', 'DingTalk', 'WeCom'].includes(app)
export function meetingLabel(app: string | null) {
  switch (app) {
    case TENCENT_MEETING: return t('Tencent Meeting')
    case 'Feishu': return t('Feishu')
    case 'DingTalk': return t('DingTalk')
    case 'WeCom': return t('WeCom')
    default: return app
  }
}

export type Rooms = { tencentRoom?: boolean; roomApps?: string[] }

/** Only an explicit observation of no meeting can clear a previously seen room. */
export async function readMeetingRooms(helper: Helper): Promise<Rooms> {
  try {
    const result = await helper(['tencent-room', leave.join('|'), inCall.join('|')]) as { inMeeting?: unknown; roomApps?: unknown } | null
    return {
      tencentRoom: typeof result?.inMeeting === 'boolean' ? result.inMeeting : undefined,
      roomApps: Array.isArray(result?.roomApps) ? result.roomApps.filter(id => typeof id === 'string') : undefined,
    }
  } catch { return {} }
}
