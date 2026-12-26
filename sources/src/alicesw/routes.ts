import { createRoutes } from '../shared/routes.ts'
import { baseUrl } from './books.ts'

const origins = {
  '01 大陆推荐地址': 'https://www.alicesw.homes',
  '02 海外永久地址': baseUrl,
  '03 大陆备用地址': 'https://www.alicesw5.homes',
  '04 大陆备用地址': 'https://www.alicesw8.homes',
}

export const { originFor, routeEntries, routeActions } = createRoutes(
  origins,
  'https://www.alicesw.me/',
  '仅填写可信站点的 HTTPS 根地址，切换后需在该站点单独登录。',
)
