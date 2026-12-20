<script setup>
import { onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';
import QRCode from 'qrcode';

const rows = ref([]);
const TYPE_LABEL = { SEMINAR: '研讨室', STUDY: '自习区', COURT: '球场', PIANO: '琴房', OTHER: '其他' };
const hm = (t) => String(t || '').slice(0, 5);
const loading = ref(false);
const createVisible = ref(false);
const createForm = reactive({ code: '', name: '', building: '教学楼 A', venue_type: 'SEMINAR', capacity: 4, open_hour: '08:00', close_hour: '22:00' });

const mwVisible = ref(false);
const current = ref(null);
const maintenance = ref([]);
const mwForm = reactive({ start_at: '', end_at: '', reason: '场地维护' });
const qr = ref('');
// 场地签到二维码
const qrVisible = ref(false);
const qrDataUrl = ref('');
const qrToken = ref('');
const qrSeconds = ref(0);
const qrVenueName = ref('');
const currentVenueId = ref(0);
let qrTimer = null;

function stopQrTimer() {
  if (qrTimer) {
    clearInterval(qrTimer);
    qrTimer = null;
  }
}

function startQrTimer(seconds) {
  stopQrTimer();
  qrSeconds.value = Math.max(1, Number(seconds) || 60);
  qrTimer = setInterval(() => {
    qrSeconds.value -= 1;
    if (qrSeconds.value <= 0) refreshQr(currentVenueId.value);
  }, 1000);
}

// 开放时段（周模板）
const tplVisible = ref(false);
const tplRows = ref([]);
const weekLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

async function openTemplates(row) {
  current.value = row;
  tplVisible.value = true;
  try {
    const data = await api.templates(row.id);
    const map = new Map((data.items || []).map((t) => [t.weekday, t]));
    tplRows.value = weekLabels.map((label, i) => {
      const hit = map.get(i + 1);
      return { weekday: i + 1, label, start: hit ? hit.start : '08:00', end: hit ? hit.end : '22:00', enabled: !!hit };
    });
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function saveTemplates() {
  const templates = tplRows.value
    .filter((r) => r.enabled)
    .map((r) => ({ weekday: r.weekday, start: r.start, end: r.end }));
  if (!templates.length) return ElMessage.warning('至少保留一天开放时段');
  try {
    await api.saveTemplates(current.value.id, templates);
    ElMessage.success('开放时段已保存');
    tplVisible.value = false;
  } catch (err) {
    ElMessage.error(err.message);
  }
}

async function load() {
  loading.value = true;
  try {
    rows.value = (await api.venues()).items.map((v) => ({
      ...v,
      typeLabel: TYPE_LABEL[v.venueType] || v.venueType,
      openText: `${hm(v.openHour)}—${hm(v.closeHour)}`,
      statusLabel: v.status === 'ACTIVE' ? '开放' : v.status === 'MAINTENANCE' ? '维护' : '关闭',
    }));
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
  qrVenueName.value = row.name;
  currentVenueId.value = row.id;
  qrVisible.value = true;
  await refreshQr(row.id);
}

async function refreshQr(venueId) {
  try {
    const data = await api.qrToken(venueId);
    qrToken.value = data.venue_token;
    qrSeconds.value = data.expires_in;
    qrDataUrl.value = await QRCode.toDataURL(data.venue_token, { margin: 1, width: 320 });
    startQrTimer(data.expires_in);
  } catch (err) {
    ElMessage.error(err.message);
  }
}

watch(qrVisible, (visible) => {
  if (!visible) stopQrTimer();
});
onUnmounted(stopQrTimer);

onMounted(load);
</script>

<template>
  <div class="card">
    <el-dialog v-model="qrVisible" :title="`${qrVenueName} · 签到二维码`" width="380px">
      <div style="text-align: center">
        <img v-if="qrDataUrl" :src="qrDataUrl" alt="场地签到二维码" style="width: 280px; height: 280px" />
        <div style="margin-top: 8px; font-size: 12px; color: #64748b">
          学生打开小程序「签到」→「扫一扫」扫此码；也可手动输入下方签到码
        </div>
        <div style="margin-top: 10px; font-family: monospace; font-size: 16px; letter-spacing: 1px">{{ qrToken }}</div>
        <div style="font-size: 12px; color: #94a3b8; margin-top: 4px">{{ qrSeconds }} 秒后自动轮换</div>
      </div>
      <template #footer>
        <el-button @click="qrVisible = false">关闭</el-button>
        <el-button type="primary" @click="refreshQr(currentVenueId)">刷新二维码</el-button>
      </template>
    </el-dialog>

    <div class="toolbar">
      <el-button type="primary" @click="createVisible = true">新建场地</el-button>
      <el-button @click="load">刷新</el-button>
      <el-alert v-if="qr" :title="qr" type="success" :closable="true" style="flex: 1" @close="qr = ''" />
    </div>

    <el-table v-loading="loading" :data="rows" border style="width: 100%">
      <el-table-column prop="code" label="编号" width="90" />
      <el-table-column prop="name" label="场地" min-width="130" />
      <el-table-column prop="building" label="楼栋" width="110" />
      <el-table-column prop="typeLabel" label="类型" width="90" />
      <el-table-column prop="capacity" label="容量" width="70" />
      <el-table-column prop="openText" label="开放时段" width="130" />
      <el-table-column label="状态" width="90">
        <template #default="{ row }">
          <span class="status-pill" :class="{ closed: row.status !== 'ACTIVE' }">{{ row.statusLabel }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="250">
        <template #default="{ row }">
          <el-button link type="primary" @click="openTemplates(row)">开放时段</el-button>
          <el-button link type="primary" @click="openMaintenance(row)">维护窗口</el-button>
          <el-dropdown trigger="click" style="margin-left: 8px">
            <el-button link type="primary">更多</el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item @click="showQr(row)">显示签到码</el-dropdown-item>
                <el-dropdown-item divided @click="toggleStatus(row)">
                  {{ row.status === 'ACTIVE' ? '关闭场地' : '重新开放' }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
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

    <el-drawer v-model="tplVisible" :title="`${current?.name || ''} · 开放时段`" size="520px">
      <el-table :data="tplRows" size="small">
        <el-table-column label="星期" width="80">
          <template #default="{ row }">{{ row.label }}</template>
        </el-table-column>
        <el-table-column label="开放" width="70">
          <template #default="{ row }">
            <el-switch v-model="row.enabled" />
          </template>
        </el-table-column>
        <el-table-column label="开始" width="130">
          <template #default="{ row }">
            <el-time-picker v-model="row.start" format="HH:mm" value-format="HH:mm" :disabled="!row.enabled" style="width: 100%" />
          </template>
        </el-table-column>
        <el-table-column label="结束" width="130">
          <template #default="{ row }">
            <el-time-picker v-model="row.end" format="HH:mm" value-format="HH:mm" :disabled="!row.enabled" style="width: 100%" />
          </template>
        </el-table-column>
      </el-table>
      <el-button type="primary" style="margin-top: 16px" @click="saveTemplates">保存</el-button>
    </el-drawer>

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
