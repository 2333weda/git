<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const rows = ref([]);
const loading = ref(false);
const createVisible = ref(false);
const createForm = reactive({ code: '', name: '', building: '教学楼 A', venue_type: 'SEMINAR', capacity: 4, open_hour: '08:00', close_hour: '22:00' });

const mwVisible = ref(false);
const current = ref(null);
const maintenance = ref([]);
const mwForm = reactive({ start_at: '', end_at: '', reason: '场地维护' });
const qr = ref('');

async function load() {
  loading.value = true;
  try {
    rows.value = (await api.venues()).items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

async function create() {
  try {
    await api.createVenue({ ...createForm, capacity: Number(createForm.capacity) });
    ElMessage.success('已创建');
    createVisible.value = false;
    load();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function toggleStatus(row) {
  const next = row.status === 'ACTIVE' ? 'CLOSED' : 'ACTIVE';
  try {
    await api.updateVenue(row.id, { status: next });
    ElMessage.success(next === 'ACTIVE' ? '已开放' : '已关闭');
    load();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function openMaintenance(row) {
  current.value = row;
  mwVisible.value = true;
  await loadMaintenance();
}

async function loadMaintenance() {
  try {
    maintenance.value = (await api.maintenance(current.value.id)).items;
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function addMaintenance() {
  if (!mwForm.start_at || !mwForm.end_at) return ElMessage.warning('请选择起止时间');
  try {
    await api.addMaintenance(current.value.id, {
      start_at: new Date(mwForm.start_at).toISOString().replace('Z', '+00:00'),
      end_at: new Date(mwForm.end_at).toISOString().replace('Z', '+00:00'),
      reason: mwForm.reason,
    });
    ElMessage.success('已添加维护窗口');
    await loadMaintenance();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function removeMaintenance(id) {
  await ElMessageBox.confirm('确认删除该维护窗口？', '提示', { type: 'warning' });
  try {
    await api.removeMaintenance(id);
    ElMessage.success('已删除');
    await loadMaintenance();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function showQr(row) {
  try {
    const data = await api.qrToken(row.id);
    qr.value = `${row.name}：${data.venue_token}（${data.expires_in} 秒后轮换）`;
  } catch (err) {
    ElMessage.error(err.message);
  }
}

onMounted(load);
</script>

<template>
  <div class="card">
    <div class="toolbar">
      <el-button type="primary" @click="createVisible = true">新建场地</el-button>
      <el-button @click="load">刷新</el-button>
      <el-alert v-if="qr" :title="qr" type="success" :closable="true" style="flex: 1" @close="qr = ''" />
    </div>

    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="code" label="编号" width="100" />
      <el-table-column prop="name" label="场地" min-width="140" />
      <el-table-column prop="building" label="楼栋" width="120" />
      <el-table-column prop="venueType" label="类型" width="100" />
      <el-table-column prop="capacity" label="容量" width="80" />
      <el-table-column prop="openHour" label="开放" width="160">
        <template #default="{ row }">{{ row.openHour }}—{{ row.closeHour }}</template>
      </el-table-column>
      <el-table-column prop="status" label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status === 'ACTIVE' ? '开放' : '关闭' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="240">
        <template #default="{ row }">
          <el-button link type="primary" @click="openMaintenance(row)">维护窗口</el-button>
          <el-button link type="primary" @click="showQr(row)">签到码</el-button>
          <el-button link type="danger" @click="toggleStatus(row)">{{ row.status === 'ACTIVE' ? '关闭' : '开放' }}</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="新建场地" width="480px">
      <el-form label-width="90px">
        <el-form-item label="编号"><el-input v-model="createForm.code" placeholder="A-203" /></el-form-item>
        <el-form-item label="名称"><el-input v-model="createForm.name" placeholder="研讨室 C" /></el-form-item>
        <el-form-item label="楼栋"><el-input v-model="createForm.building" /></el-form-item>
        <el-form-item label="类型">
          <el-select v-model="createForm.venue_type">
            <el-option label="研讨室" value="SEMINAR" />
            <el-option label="自习区" value="STUDY" />
            <el-option label="球场" value="COURT" />
            <el-option label="琴房" value="PIANO" />
            <el-option label="其他" value="OTHER" />
          </el-select>
        </el-form-item>
        <el-form-item label="容量"><el-input-number v-model="createForm.capacity" :min="1" :max="200" /></el-form-item>
        <el-form-item label="开放时间">
          <el-time-picker v-model="createForm.open_hour" format="HH:mm" value-format="HH:mm" style="width: 130px" />
          <span style="margin: 0 8px">—</span>
          <el-time-picker v-model="createForm.close_hour" format="HH:mm" value-format="HH:mm" style="width: 130px" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" @click="create">创建</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="mwVisible" :title="`${current?.name || ''} · 维护窗口`" size="520px">
      <el-form label-width="80px">
        <el-form-item label="开始">
          <el-date-picker v-model="mwForm.start_at" type="datetime" placeholder="选择开始时间" style="width: 100%" />
        </el-form-item>
        <el-form-item label="结束">
          <el-date-picker v-model="mwForm.end_at" type="datetime" placeholder="选择结束时间" style="width: 100%" />
        </el-form-item>
        <el-form-item label="原因"><el-input v-model="mwForm.reason" /></el-form-item>
        <el-button type="primary" @click="addMaintenance">添加</el-button>
      </el-form>

      <el-table :data="maintenance" size="small" style="margin-top: 16px">
        <el-table-column prop="start_at" label="开始" min-width="150" />
        <el-table-column prop="end_at" label="结束" min-width="150" />
        <el-table-column prop="reason" label="原因" width="110" />
        <el-table-column label="" width="70">
          <template #default="{ row }">
            <el-button link type="danger" @click="removeMaintenance(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>
  </div>
</template>
