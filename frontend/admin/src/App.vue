<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getUser, setToken, setUser } from './api';

const route = useRoute();
const router = useRouter();
const user = computed(() => getUser());
const isLogin = computed(() => route.path === '/login');

function logout() {
  setToken(null);
  setUser(null);
  router.push('/login');
}
</script>

<template>
  <router-view v-if="isLogin" />

  <el-container v-else class="layout">
    <el-aside width="208px" class="sidebar">
      <div class="brand">
        <span class="brand-mark">约</span>
        <div>
          <div class="brand-name">智约</div>
          <div class="brand-sub">管理后台</div>
        </div>
      </div>

      <el-menu :default-active="route.path" router class="menu">
        <el-menu-item index="/venues">场地与时段</el-menu-item>
        <el-menu-item index="/approvals">预约审批</el-menu-item>
        <el-menu-item index="/bookings">预约管理</el-menu-item>
        <el-menu-item index="/rules">规则参数</el-menu-item>
        <el-menu-item index="/users">用户与角色</el-menu-item>
        <el-menu-item index="/failures">爽约名单</el-menu-item>
        <el-menu-item index="/utilization">利用率统计</el-menu-item>
        <el-menu-item index="/logs">操作日志</el-menu-item>
      </el-menu>
    </el-aside>

    <el-container>
      <el-header class="header">
        <div class="header-title">{{ route.meta.title || '' }}</div>
        <div class="header-user">
          <span class="role-pill">{{ user?.role === 'COLLEGE_ADMIN' ? '学院管理员' : '场地管理员' }}</span>
          <span class="username">{{ user?.name }}</span>
          <el-button link type="primary" @click="logout">退出</el-button>
        </div>
      </el-header>
      <el-main class="main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>
