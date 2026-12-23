import { CommunityPage, Tabs } from '@oevery/qysg-source-kit/ui'

function postcard() {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 240
  const context = canvas.getContext('2d')!
  context.fillStyle = '#f4eee0'
  context.fillRect(0, 0, 480, 240)
  context.fillStyle = '#3b6458'
  context.font = '26px serif'
  context.fillText('寄往云海镇', 38, 76)
  context.font = '20px serif'
  context.fillText('等雨停了，就沿着旧路回来。', 38, 178)
  context.strokeStyle = '#b67e62'
  context.lineWidth = 3
  context.beginPath()
  context.arc(395, 67, 44, 0, Math.PI * 2)
  context.stroke()
  context.fillStyle = '#b67e62'
  context.fillText('云海', 375, 74)
  return canvas.toDataURL()
}

const tabs = [
  {
    id: 'book',
    comments: [
      {
        id: 'a',
        author: '迟雨',
        badge: '精读',
        rating: { value: 4.5 },
        createdAt: '10:24',
        content: '最喜欢邮局那段，雨声把两封信连了起来。',
        likes: 12,
        replies: [
          {
            id: 'b',
            author: '白露',
            createdAt: '10:31',
            content: '重读才发现第一章已经写了地址。',
          },
          {
            id: 'e',
            author: '南风',
            createdAt: '10:42',
            content: '还有信封上的邮戳，日期也对上了。',
          },
          {
            id: 'f',
            author: '白露',
            createdAt: '10:48',
            content: '难怪他看到信封就笑了。',
          },
        ],
      },
      {
        id: 'c',
        createdAt: '昨天 21:36',
        author: '林静',
        content: '想沿着这条旧路走一次。',
        rating: { value: 8.6, max: 10 },
        images: [
          postcard(),
        ],
      },
      {
        id: 'long',
        author: '在云海镇的旧邮局等一封迟到了很多年的信',
        badge: '作者',
        createdAt: '昨天 20:15',
        likes: 128,
        content: '信里写的是同一条路，每个人记住的却是不同的风景。邮局门口的槐树，车站后的小桥，还有那盏每到雨天就会亮起的灯。最喜欢结尾那一笔，收信人走到桥上，终于看见了对岸等着他的人。',
        replies: [
          {
            id: 'long-reply',
            author: '南风',
            content: '桥边的灯在第一章也出现过。她第一次来镇上时迷了路，邮差举着灯带她过桥。再读到这里，才明白她为什么一直把那张旧车票夹在信纸里。',
          },
        ],
      },
    ],
  },
  {
    id: 'chapter',
    comments: [
      {
        id: 'before',
        author: '南风',
        content: '开头那句写得真好。',
      },
      {
        id: 'd',
        author: '江远',
        content: '第二章的重逢让我想起了家乡。'.repeat(16),
      },
      {
        id: 'street',
        author: '初夏',
        content: '你们还记得家乡的老街吗？',
        replies: [
          { id: 'd1', author: '白露', content: '我也在这样的街口等过人，读完这一段就想回去看看。' },
          { id: 'd2', author: '远山', content: '那家邮局门前的树，现在应该已经能遮住半条街了吧。' },
          { id: 'd3', author: '江远', content: '去年回去看过，老树还在，旁边多了一间小小的书店。' },
          { id: 'd4', author: '南风', content: '下次回去也想去书店坐坐，给很久没见的朋友写封信。' },
        ],
      },
      { id: 'after1', author: '白露', content: '最喜欢这章最后一段。' },
      { id: 'after2', author: '南风', content: '信封上的地址又出现了。' },
      { id: 'after3', author: '远山', content: '回头再看第一章，才发现原来早有伏笔。' },
      {
        id: 'after4',
        author: '晴川',
        content: '期待下一章。',
      },
    ],
  },
  {
    id: 'notes',
    label: '摘记',
    content: '车站尽头的灯，在雨里亮了一夜。',
  },
]
export default function Comments() {
  return (
    <>
      <h1 class="qysg-title">云海来信</h1>
      <Tabs
        restoreScroll
        items={tabs.map(tab => ({
          id: tab.id,
          label: tab.label ?? (tab.id === 'book'
            ? '书评'
            : '章评'),
          content: tab.content ?? <CommunityPage comments={tab.comments ?? []} />,
        }))}
      />
    </>
  )
}
