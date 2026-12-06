<script setup>
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const rows = ref([]);
const loading = ref(false);
const status = ref('PENDING');

async function load() {
  loading.value = true;
  try {
    rows.value = (await api.approvals(status.value)).items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

async function decide(row, action) {
  const { value } = await ElMessageBox.prompt(action === 'approve' ? '审批意见（可留空）' : '驳回理由', '确认操作', {
    inputPlaceholder: action === 'approve' ? '同意' : '请说明原因',
    inputValue: action === 'approve' ? '同意' : '',
  });
  try {
    await (action === 'approve' ? api.approve(row.id, value) : api.reject(row.id, value));
    ElMessage.success(action === 'approve' ? '已通过' : '已驳回');
    load();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

onMounted(load);
</script>

<template>
  <div class="card">
    <div class="toolbar">
      <el-select v-model="status" style="width: 160px" @change="load">
        <el-option label="待审批" value="PENDING" />
        <el-option label="已通过" value="APPROVED" />
        <el-option label="已驳回" value="REJECTED" />
      </el-select>
      <el-button @click="load">刷新</el-button>
    </div>

    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="id" label="编号" width="80" />
      <el-table-column prop="applicant_name" label="申请人" width="110" />
      <el-table-column prop="resource_name" label="场地" width="120" />
      <el-table-column label="时段" min-width="230">
        <template #default="{ row }">{{ row.start_at }} ~ {{ row.end_at }}</template>
      </el-table-column>
      <el-table-column prop="request_type" label="类型" width="130">
        <template #default="{ row }">
          {{ { OVER_LONG: '超时长', CROSS_VENUE: '跨场地', COMPENSATION: '补偿' }[row.request_type] }}
        </template>
      </el-table-column>
      <el-table-column prop="reason" label="理由" min-width="160" />
      <el-table-column label="操作" width="150" v-if="status === 'PENDING'">
        <template #default="{ row }">
          <el-button link type="primary" @click="decide(row, 'approve')">通过</el-button>
          <el-button link type="danger" @click="decide(row, 'reject')">驳回</el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>
