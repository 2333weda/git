<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

function fmt(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const range = reactive({ from: fmt(new Date(Date.now() - 30 * 86400000)), to: fmt(new Date()) });
const suspendedOnly = ref(false);
const rows = ref([]);
const loading = ref(false);

async function load() {
  loading.value = true;
  try {
    rows.value = (await api.noShows({ from: range.from, to: range.to, suspended_only: suspendedOnly.value ? 'true' : '' })).items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

async function exportCsv() {
  try {
    const job = await api.createExport('NO_SHOW', { from: range.from, to: range.to });
    await api.downloadExport(`/api/v1/admin/exports/${job.job_id}/download`);
    ElMessage.success(`已导出 ${job.row_count} 行`);
  } catch (err) {
    ElMessage.error(err.message);
  }
}

onMounted(load);
</script>

<template>
  <div class="card">
    <div class="toolbar">
      <el-date-picker v-model="range.from" type="date" value-format="YYYY-MM-DD" style="width: 150px" />
      <span>—</span>
      <el-date-picker v-model="range.to" type="date" value-format="YYYY-MM-DD" style="width: 150px" />
      <el-checkbox v-model="suspendedOnly" @change="load">只看停权中</el-checkbox>
      <el-button type="primary" @click="load">查询</el-button>
      <el-button @click="exportCsv">导出 CSV</el-button>
    </div>

    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="booking_no" label="预约号" width="180" />
      <el-table-column prop="name" label="姓名" width="100" />
      <el-table-column prop="phone" label="手机号" width="140" />
      <el-table-column prop="resource_name" label="场地" width="130" />
      <el-table-column prop="start_at" label="预约时间" min-width="190" />
      <el-table-column prop="no_show_at" label="判定爽约" min-width="190" />
      <el-table-column prop="no_show_count_90d" label="90 天次数" width="100" />
      <el-table-column prop="suspended_until" label="停权至" width="190" />
    </el-table>
  </div>
</template>
