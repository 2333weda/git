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

// 绑定场地（仅场地管理员）
const bindVisible = ref(false);
const bindUser = ref(null);
const venueOptions = ref([]);
const checkedResourceIds = ref([]);

async function openBind(row) {
  if (row.role !== 'MANAGER') return ElMessage.warning('只有场地管理员需要绑定场地');
  bindUser.value = row;
  bindVisible.value = true;
  try {
    const [venues, bound] = await Promise.all([api.venues(), api.userResources(row.id)]);
    venueOptions.value = venues.items;
    checkedResourceIds.value = (bound.items || []).map((v) => v.id);
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function saveBind() {
  try {
    await api.bindResources(bindUser.value.id, checkedResourceIds.value);
    ElMessage.success('绑定已保存');
    bindVisible.value = false;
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
          <span class="status-pill" :class="{ closed: row.status !== 'ACTIVE' }">{{ row.status === 'ACTIVE' ? '正常' : '停用' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="250">
        <template #default="{ row }">
          <el-button link type="primary" :disabled="row.role !== 'MANAGER'" @click="openBind(row)">绑定场地</el-button>
          <el-button link type="primary" @click="reveal(row)">查看手机号</el-button>
          <el-button link type="danger" :disabled="row.status !== 'ACTIVE'" @click="disable(row)">停用</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="bindVisible" :title="`${bindUser?.name || ''} · 绑定场地`" width="460px">
      <el-checkbox-group v-model="checkedResourceIds">
        <el-checkbox v-for="v in venueOptions" :key="v.id" :value="v.id" style="display: block; margin: 6px 0">
          {{ v.name }}（{{ v.building }}）
        </el-checkbox>
      </el-checkbox-group>
      <template #footer>
        <el-button @click="bindVisible = false">取消</el-button>
        <el-button type="primary" @click="saveBind">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>
