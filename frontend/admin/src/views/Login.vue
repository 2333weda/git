<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { api, setToken, setUser } from '../api';

const router = useRouter();
const form = reactive({ account: 'M0001', password: 'zhiyue123' });
const loading = ref(false);

async function submit() {
  if (!form.account || !form.password) return ElMessage.warning('请输入账号和密码');
  loading.value = true;
  try {
    const data = await api.login(form.account, form.password);
    setToken(data.access_token);
    setUser(data.user);
    ElMessage.success(`欢迎，${data.user.name}`);
    router.push('/venues');
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="login-wrap">
    <div class="login-card">
      <div class="login-title">智约 · 管理后台</div>
      <div class="login-sub">场地管理员 / 学院管理员登录</div>

      <el-form label-position="top" @submit.prevent="submit">
        <el-form-item label="账号（学号 / 工号）">
          <el-input v-model="form.account" placeholder="M0001" autocomplete="username" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" type="password" show-password autocomplete="current-password" @keyup.enter="submit" />
        </el-form-item>
        <el-button type="primary" :loading="loading" style="width: 100%" @click="submit">登录</el-button>
      </el-form>

      <div style="margin-top: 14px; font-size: 12px; color: #9ca3af">
        测试账号：M0001 / zhiyue123（场地管理员），C0001 / zhiyue123（学院管理员）
      </div>
    </div>
  </div>
</template>
