import { createRouter, createWebHashHistory } from 'vue-router';
import { getToken } from './api';
import Login from './views/Login.vue';
import Venues from './views/Venues.vue';
import Approvals from './views/Approvals.vue';
import Bookings from './views/Bookings.vue';
import Rules from './views/Rules.vue';
import Users from './views/Users.vue';
import Failures from './views/Failures.vue';
import Utilization from './views/Utilization.vue';
import Logs from './views/Logs.vue';

const routes = [
  { path: '/login', component: Login, meta: { public: true } },
  { path: '/', redirect: '/venues' },
  { path: '/venues', component: Venues, meta: { title: '场地与时段' } },
  { path: '/approvals', component: Approvals, meta: { title: '预约审批' } },
  { path: '/bookings', component: Bookings, meta: { title: '预约管理' } },
  { path: '/rules', component: Rules, meta: { title: '规则参数' } },
  { path: '/users', component: Users, meta: { title: '用户与角色' } },
  { path: '/failures', component: Failures, meta: { title: '爽约名单' } },
  { path: '/utilization', component: Utilization, meta: { title: '利用率统计' } },
  { path: '/logs', component: Logs, meta: { title: '操作日志' } },
];

const router = createRouter({ history: createWebHashHistory(), routes });

router.beforeEach((to) => {
  if (!to.meta.public && !getToken()) return { path: '/login' };
  return true;
});

export default router;
