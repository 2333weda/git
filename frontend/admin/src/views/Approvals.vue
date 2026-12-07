<script setup>
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api, getToken } from '../api';

const tab = ref('approvals');

// ---- 预约审批 ----
const approvals = ref([]);
const approvalStatus = ref('PENDING');
const loadingApprovals = ref(false);

async function loadApprovals() {
  loadingApprovals.value = true;
  try {
    approvals.value = (await api.approvals(approvalStatus.value)).items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loadingApprovals.value = false;
  }
}

async function decideApproval(row, action) {
  const { value } = await ElMessageBox.prompt(action === 'approve' ? '审批意见（可留空）' : '驳回理由', '确认操作', {
    inputPlaceholder: action === 'approve' ? '同意' : '请说明原因',
    inputValue: action === 'approve' ? '同意' : '',
  });
  try {
    await (action === 'approve' ? api.approve(row.id, value) : api.reject(row.id, value));
    ElMessage.success(action === 'approve' ? '已通过' : '已驳回');
    loadApprovals();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

// ---- 申诉审核 ----
const appeals = ref([]);
const appealStatus = ref('PENDING_REVIEW');
const loadingAppeals = ref(false);

function imagesOf(row) {
  if (!row.images) return [];
  try {
    const arr = typeof row.images === 'string' ? JSON.parse(row.images) : row.images;
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function fileUrl(key) {
  return `/api/v1/files/${key}?token=${encodeURIComponent(getToken())}`;
}

async function loadAppeals() {
  loadingAppeals.value = true;
  try {
    appeals.value = (await api.appeals(appealStatus.value)).items;
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loadingAppeals.value = false;
  }
}

async function decideAppeal(row, action) {
  const { value } = await ElMessageBox.prompt(action === 'approve' ? '核准意见' : '驳回理由', '申诉审核', {
    inputPlaceholder: action === 'approve' ? '材料有效，撤销爽约' : '请说明不通过的原因',
    inputValue: action === 'approve' ? '材料有效' : '',
  });
  try {
    await (action === 'approve' ? api.approveAppeal(row.id, value) : api.rejectAppeal(row.id, value));
    ElMessage.success(action === 'approve' ? '申诉已通过' : '申诉已驳回');
    loadAppeals();
  } catch (err) {
    ElMessage.error(err.message);
  }
}

function switchTab(name) {
  if (name === 'appeals') loadAppeals();
  else loadApprovals();
}

onMounted(loadApprovals);
</script>

<template>
  <div class="card">
    <el-tabs v-model="tab" @tab-change="switchTab">
      <el-tab-pane label="预约审批" name="approvals">
        <div class="toolbar">
          <el-select v-model="approvalStatus" style="width: 150px" @change="loadApprovals">
            <el-option label="待审批" value="PENDING" />
            <el-option label="已通过" value="APPROVED" />
            <el-option label="已驳回" value="REJECTED" />
          </el-select>
          <el-button @click="loadApprovals">刷新</el-button>
        </div>

        <el-table v-loading="loadingApprovals" :data="approvals" border>
          <el-table-column prop="id" label="编号" width="80" />
          <el-table-column prop="applicant_name" label="申请人" width="110" />
          <el-table-column prop="resource_name" label="场地" width="120" />
          <el-table-column label="时段" min-width="220">
            <template #default="{ row }">{{ row.start_at }} ~ {{ row.end_at }}</template>
          </el-table-column>
          <el-table-column label="类型" width="120">
            <template #default="{ row }">
              {{ { OVER_LONG: '超时长', CROSS_VENUE: '跨场地', COMPENSATION: '补偿' }[row.request_type] }}
            </template>
          </el-table-column>
          <el-table-column prop="reason" label="理由" min-width="150" />
          <el-table-column v-if="approvalStatus === 'PENDING'" label="操作" width="140">
            <template #default="{ row }">
              <el-button link type="primary" @click="decideApproval(row, 'approve')">通过</el-button>
              <el-button link type="danger" @click="decideApproval(row, 'reject')">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="申诉审核" name="appeals">
        <div class="toolbar">
          <el-select v-model="appealStatus" style="width: 150px" @change="loadAppeals">
            <el-option label="待审核" value="PENDING_REVIEW" />
            <el-option label="已通过" value="ACCEPTED" />
            <el-option label="已驳回" value="REJECTED" />
          </el-select>
          <el-button @click="loadAppeals">刷新</el-button>
        </div>

        <el-table v-loading="loadingAppeals" :data="appeals" border>
          <el-table-column prop="id" label="编号" width="70" />
          <el-table-column prop="bookingNo" label="预约号" width="170" />
          <el-table-column prop="resourceName" label="场地" width="110" />
          <el-table-column prop="content" label="申诉内容" min-width="200" />
          <el-table-column label="截图" width="150">
            <template #default="{ row }">
              <el-image
                v-for="key in imagesOf(row)"
                :key="key"
                :src="fileUrl(key)"
                :preview-src-list="imagesOf(row).map(fileUrl)"
                fit="cover"
                style="width: 40px; height: 40px; margin-right: 4px; border-radius: 4px"
              />
              <span v-if="!imagesOf(row).length" class="muted">无</span>
            </template>
          </el-table-column>
          <el-table-column prop="createdAt" label="提交时间" width="180" />
          <el-table-column v-if="appealStatus === 'PENDING_REVIEW'" label="操作" width="140">
            <template #default="{ row }">
              <el-button link type="primary" @click="decideAppeal(row, 'approve')">通过</el-button>
              <el-button link type="danger" @click="decideAppeal(row, 'reject')">驳回</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>
