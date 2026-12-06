import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import 'element-plus/dist/index.css';
import App from './App.vue';
import router from './router';
import './styles.css';

// 仅开发环境：允许通过 ?dev_token=... 注入登录态，便于自动化截图与本地联调
if (import.meta.env.DEV) {
  const token = new URLSearchParams(window.location.search).get('dev_token');
  if (token) {
    localStorage.setItem('zy_token', token);
    const role = new URLSearchParams(window.location.search).get('dev_role') || 'MANAGER';
    localStorage.setItem('zy_user', JSON.stringify({ name: '演示管理员', role }));
  }
}

createApp(App).use(router).use(ElementPlus, { locale: zhCn }).mount('#app');
