<script setup>
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

const rows = ref([]);
const keyword = ref('');
const loading = ref(false);

async function load() {
  loading.value = true;
  try {
    rows.value = (await api.users({ keyword: keyword.value })).items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

async function changeRole(row, role) {
  try {
    await api.setRole(row.id, role);
    ElMessage.success('角色已更新');
    load();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function disable(row) {
  try {
    await api.disableUser(row.id);
    ElMessage.success('已停用');
    load();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function reveal(row) {
  try {
    const data = await api.revealPhone(row.id);
    ElMessage.success(`${data.name} 的手机号：${data.phone}（本次查看已记录审计日志）`);
  } catch (err) {
    ElMessage.error(err.message);
  }
}

onMounted(load);
</script>

<template>
  <div class="card">
    <div class="toolbar">
      <el-input v-model="keyword" placeholder="按姓名或学号搜索" style="width: 220px" clearable @keyup.enter="load" />
      <el-button type="primary" @click="load">搜索</el-button>
      <el-alert type="info" :closable="false" title="手机号默认脱敏；查看全号会写入审计日志" style="flex: 1" />
    </div>

    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="id" label="ID" width="70" />
      <el-table-column prop="name" label="姓名" width="120" />
      <el-table-column prop="student_no" label="学号 / 工号" width="130" />
      <el-table-column prop="phone_masked" label="手机号" width="140" />
      <el-table-column prop="role" label="角色" width="150">
        <template #default="{ row }">
          <el-select :model-value="row.role" size="small" @change="(v) => changeRole(row, v)">
            <el-option label="学生" value="STUDENT" />
            <el-option label="场地管理员" value="MANAGER" />
            <el-option label="学院管理员" value="COLLEGE_ADMIN" />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column prop="credit_score" label="信用分" width="90" />
      <el-table-column prop="status" label="状态" width="90">
        <template #default="{ row }">
          <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'danger'">{{ row.status === 'ACTIVE' ? '正常' : '停用' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="180">
        <template #default="{ row }">
          <el-button link type="primary" @click="reveal(row)">查看手机号</el-button>
          <el-button link type="danger" :disabled="row.status !== 'ACTIVE'" @click="disable(row)">停用</el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>
