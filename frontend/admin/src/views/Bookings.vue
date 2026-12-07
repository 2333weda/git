<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const rows = ref([]);
const loading = ref(false);
const filters = reactive({ date: '', status: '' });
const checkinVisible = ref(false);
const current = ref(null);
const remark = ref('');

async function load() {
  loading.value = true;
  try {
    const data = await api.adminBookings({ date: filters.date, status: filters.status });
    rows.value = data.items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

function openCheckin(row) {
  current.value = row;
  remark.value = '';
  checkinVisible.value = true;
}

async function submitCheckin() {
  if (!remark.value.trim()) return ElMessage.warning('补录必须填写原因');
  try {
    await api.adminCheckin(current.value.id, remark.value.trim());
    ElMessage.success('已补录签到');
    checkinVisible.value = false;
    load();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function cancel(row) {
  await ElMessageBox.confirm(`确认取消 ${row.booking_no}？时段将释放`, '取消预约', { type: 'warning' });
  try {
    await api.adminCancelBooking(row.id);
    ElMessage.success('已取消');
    load();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

const STATUS = { PENDING: '待签到', CHECKED_IN: '使用中', COMPLETED: '已完成', CANCELLED: '已取消', NO_SHOW: '爽约' };

onMounted(load);
</script>

<template>
  <div class="card">
    <div class="toolbar">
      <el-date-picker v-model="filters.date" type="date" value-format="YYYY-MM-DD" placeholder="按日期筛选" style="width: 160px" @change="load" />
      <el-select v-model="filters.status" placeholder="全部状态" clearable style="width: 140px" @change="load">
        <el-option v-for="(label, key) in STATUS" :key="key" :label="label" :value="key" />
      </el-select>
      <el-button @click="load">刷新</el-button>
      <el-alert type="info" :closable="false" title="补录签到必须填写原因；取消预约会立即释放时段" style="flex: 1" />
    </div>

    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="booking_no" label="预约号" width="180" />
      <el-table-column prop="user_name" label="学生" width="100" />
      <el-table-column prop="resource_name" label="场地" width="120" />
      <el-table-column label="时段" min-width="230">
        <template #default="{ row }">{{ row.start_at }} ~ {{ row.end_at }}</template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <span class="status-pill" :class="{ closed: row.status !== 'PENDING' && row.status !== 'CHECKED_IN' }">
            {{ STATUS[row.status] || row.status }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="200">
        <template #default="{ row }">
          <el-button link type="primary" :disabled="row.status !== 'PENDING'" @click="openCheckin(row)">补录签到</el-button>
          <el-button link type="danger" :disabled="!['PENDING', 'CHECKED_IN'].includes(row.status)" @click="cancel(row)">取消</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="checkinVisible" title="补录签到" width="420px">
      <div style="margin-bottom: 8px; color: #64748b">
        {{ current?.booking_no }} · {{ current?.user_name }} · {{ current?.resource_name }}
      </div>
      <el-input v-model="remark" type="textarea" :rows="3" maxlength="100" show-word-limit placeholder="补录原因（必填），例如：设备故障，人工补录" />
      <template #footer>
        <el-button @click="checkinVisible = false">取消</el-button>
        <el-button type="primary" @click="submitCheckin">确认补录</el-button>
      </template>
    </el-dialog>
  </div>
</template>
