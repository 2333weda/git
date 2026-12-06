<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

const filters = reactive({ action_type: '', page: 1, page_size: 20 });
const rows = ref([]);
const total = ref(0);
const loading = ref(false);

const ACTIONS = [
  'BOOKING_CANCEL', 'BOOKING_CHECKIN', 'BOOKING_CHECKIN_ADMIN', 'BOOKING_NO_SHOW',
  'ROLE_GRANT', 'USER_DISABLE', 'PROFILE_VIEW_PHONE', 'APPROVAL_APPROVE', 'APPROVAL_REJECT',
  'APPEAL_APPROVE', 'APPEAL_REJECT', 'MAINTENANCE_ADD', 'SUSPENSION_LIFT', 'USER_UPDATE',
];

async function load() {
  loading.value = true;
  try {
    const data = await api.logs(filters);
    rows.value = data.items;
    total.value = data.total;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="card">
    <div class="toolbar">
      <el-select v-model="filters.action_type" placeholder="全部动作" clearable style="width: 210px" @change="load">
        <el-option v-for="a in ACTIONS" :key="a" :label="a" :value="a" />
      </el-select>
      <el-button type="primary" @click="load">查询</el-button>
      <el-alert type="info" :closable="false" title="日志只读、只追加，保留 180 天" style="flex: 1" />
    </div>

    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="created_at" label="时间" width="200" />
      <el-table-column prop="actor_name" label="操作人" width="130" />
      <el-table-column prop="actor_role" label="角色" width="130" />
      <el-table-column prop="action" label="动作" width="200" />
      <el-table-column label="对象" width="160">
        <template #default="{ row }">{{ row.target_type }}#{{ row.target_id }}</template>
      </el-table-column>
      <el-table-column prop="ip" label="来源 IP" width="140" />
    </el-table>

    <el-pagination
      style="margin-top: 14px"
      layout="prev, pager, next, total"
      :total="total"
      :page-size="filters.page_size"
      :current-page="filters.page"
      @current-change="(p) => { filters.page = p; load(); }"
    />
  </div>
</template>
