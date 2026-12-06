<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

function fmt(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const range = reactive({ from: fmt(new Date(Date.now() - 6 * 86400000)), to: fmt(new Date(Date.now() + 86400000)) });
const rows = ref([]);
const loading = ref(false);

async function load() {
  loading.value = true;
  try {
    rows.value = (await api.utilization({ from: range.from, to: range.to })).items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

async function exportCsv() {
  try {
    const job = await api.createExport('UTILIZATION', { from: range.from, to: range.to });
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
      <el-button type="primary" @click="load">查询</el-button>
      <el-button @click="exportCsv">导出 CSV</el-button>
      <el-alert type="info" :closable="false" title="利用率 = 已占用时隙 ÷ 可约时隙（已剔除维护窗口）" style="flex: 1" />
    </div>

    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="date" label="日期" width="130" />
      <el-table-column prop="resource_name" label="场地" width="150" />
      <el-table-column prop="occupied_slots" label="已占时隙" width="110" />
      <el-table-column prop="available_slots" label="可约时隙" width="110" />
      <el-table-column label="利用率" min-width="180">
        <template #default="{ row }">
          <el-progress :percentage="Math.round(row.rate * 100)" :stroke-width="10" />
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>
