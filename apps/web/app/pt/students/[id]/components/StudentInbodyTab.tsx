'use client';

import dynamic from 'next/dynamic';
import type { StudentInbodyTabProps } from '../../../../../interface';

const TransformationJourneySlider = dynamic(
  () => import('../../../../profile/components/TransformationJourneySlider'),
  {
    ssr: false,
    loading: () => (
      <section className="bento-card rounded-2xl p-4 sm:p-6 md:p-8 flex flex-col gap-4 border border-outline-variant/30 animate-pulse">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="space-y-2">
            <div className="h-6 w-48 rounded-lg bg-slate-200 dark:bg-white/10" />
            <div className="h-4 w-56 rounded-full bg-slate-200/80 dark:bg-white/5" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-28 rounded-lg bg-slate-200 dark:bg-white/10" />
            <div className="h-8 w-24 rounded-lg bg-slate-200 dark:bg-white/10" />
          </div>
        </div>
        <div className="w-full h-[440px] sm:h-[520px] md:h-[580px] lg:h-[620px] rounded-2xl bg-slate-200/70 dark:bg-white/5 border border-slate-200/60 dark:border-white/10" />
        <div className="flex justify-between items-center">
          <div className="h-3.5 w-60 rounded bg-slate-200/80 dark:bg-white/5" />
          <div className="h-3.5 w-16 rounded bg-slate-200 dark:bg-white/10" />
        </div>
      </section>
    ),
  },
);

const InBodyStockChart = dynamic(() => import('./InBodyStockChart'), {
  ssr: false,
  loading: () => (
    <div className="space-y-4 sm:space-y-5 animate-pulse">
      <section className="bg-white dark:bg-[#141b17] rounded-3xl border border-slate-200/80 dark:border-white/10 p-5 shadow-xs">
        <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-white/10 text-center">
          {[0, 1, 2].map((i) => (
            <div key={i} className="px-2 flex flex-col items-center gap-2">
              <div className="h-4 w-16 rounded bg-slate-200 dark:bg-white/10" />
              <div className="h-7 w-14 rounded bg-slate-200 dark:bg-white/10" />
            </div>
          ))}
        </div>
      </section>
      <div className="flex justify-center py-0.5">
        <div className="h-6 w-52 rounded bg-slate-200 dark:bg-white/10" />
      </div>
      <div className="flex justify-center">
        <div className="h-10 w-72 rounded-2xl bg-slate-200 dark:bg-white/10" />
      </div>
      <section className="bg-white dark:bg-[#141b17] rounded-3xl border border-slate-200/80 dark:border-white/10 p-5 pt-6 pb-7 shadow-xs">
        <div className="w-full h-[220px] rounded-2xl bg-slate-100 dark:bg-white/5" />
      </section>
    </div>
  ),
});

const StudentInbodyTab = ({
  studentId,
  inbodyWeight,
  initialWeight,
  inbodyHeight,
  inbodyFat,
  inbodyMuscle,
  targetWeight,
  goal,
  chartMetric,
  isEditingInBody,
  historyPoints,
  saving,
  onChartMetricChange,
  onToggleEditInBody,
  onInbodyWeightChange,
  onInbodyHeightChange,
  onInbodyFatChange,
  onInbodyMuscleChange,
  onSaveInBody,
}: StudentInbodyTabProps) => {
  return (
    <section className="space-y-4 sm:space-y-6">
      {/* InBody Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bento-card rounded-xl sm:rounded-2xl p-3.5 sm:p-5 border border-outline-variant/30 space-y-1">
          <span className="text-[11px] sm:text-xs text-on-surface-variant font-medium truncate block">Cân nặng hiện tại</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-extrabold text-on-surface truncate">{inbodyWeight}</span>
            <span className="text-xs font-bold text-primary">Kg</span>
          </div>
        </div>

        <div className="bento-card rounded-xl sm:rounded-2xl p-3.5 sm:p-5 border border-outline-variant/30 space-y-1">
          <span className="text-[11px] sm:text-xs text-on-surface-variant font-medium truncate block">Chiều cao</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-extrabold text-on-surface truncate">{inbodyHeight}</span>
            <span className="text-xs font-bold text-primary">Cm</span>
          </div>
        </div>

        <div className="bento-card rounded-xl sm:rounded-2xl p-3.5 sm:p-5 border border-outline-variant/30 space-y-1">
          <span className="text-[11px] sm:text-xs text-on-surface-variant font-medium truncate block">Tỷ lệ mỡ (Body Fat)</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-extrabold text-amber-700 dark:text-amber-400 truncate">{inbodyFat}</span>
            <span className="text-xs font-bold text-amber-700 dark:text-amber-400">%</span>
          </div>
        </div>

        <div className="bento-card rounded-xl sm:rounded-2xl p-3.5 sm:p-5 border border-outline-variant/30 space-y-1">
          <span className="text-[11px] sm:text-xs text-on-surface-variant font-medium truncate block">Khối lượng cơ</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-extrabold text-blue-700 dark:text-blue-400 truncate">{inbodyMuscle}</span>
            <span className="text-xs font-bold text-blue-700 dark:text-blue-400">Kg</span>
          </div>
        </div>
      </div>

      {/* InBody Edit / Action Bar */}
      <div className="bento-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 border border-outline-variant/30 space-y-4 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-lg font-bold text-on-surface">
              Theo Dõi Chỉ Số InBody & Thay Đổi
            </h3>

          <button
            type="button"
            onClick={() => onToggleEditInBody(!isEditingInBody)}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-surface-bright border border-slate-300 dark:border-white/10 text-on-surface font-bold text-xs flex items-center justify-center hover:text-primary hover:border-primary/40 transition-colors cursor-pointer self-start sm:self-auto"
          >
            {isEditingInBody ? 'Đóng Form' : 'Cập Nhật InBody Mới'}
          </button>
        </div>

        {/* Edit InBody Form */}
        {isEditingInBody && (
          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-surface-bright/40 border border-primary/30 space-y-4 animate-in fade-in duration-200">
            <h4 className="font-extrabold text-sm text-primary-dark dark:text-primary">
              Nhập kết quả đo InBody mới nhất
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-on-surface-variant font-medium mb-1">
                  Cân nặng (Kg)
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="0"
                  value={inbodyWeight === 0 ? '' : inbodyWeight}
                  onChange={(e) =>
                    onInbodyWeightChange(e.target.value === '' ? 0 : Number(e.target.value))
                  }
                  className="w-full bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 text-on-surface font-extrabold focus:border-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-on-surface-variant font-medium mb-1">
                  Chiều cao (Cm)
                </label>
                <input
                  type="number"
                  placeholder="0"
                  value={inbodyHeight === 0 ? '' : inbodyHeight}
                  onChange={(e) =>
                    onInbodyHeightChange(e.target.value === '' ? 0 : Number(e.target.value))
                  }
                  className="w-full bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 text-on-surface font-extrabold focus:border-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-on-surface-variant font-medium mb-1">
                  Body Fat (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="0"
                  value={inbodyFat === 0 ? '' : inbodyFat}
                  onChange={(e) =>
                    onInbodyFatChange(e.target.value === '' ? 0 : Number(e.target.value))
                  }
                  className="w-full bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 text-amber-700 dark:text-amber-400 font-extrabold focus:border-amber-400 outline-none"
                />
              </div>

              <div>
                <label className="block text-on-surface-variant font-medium mb-1">
                  Khối cơ (Kg)
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="0"
                  value={inbodyMuscle === 0 ? '' : inbodyMuscle}
                  onChange={(e) =>
                    onInbodyMuscleChange(e.target.value === '' ? 0 : Number(e.target.value))
                  }
                  className="w-full bg-white dark:bg-black/40 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 text-blue-700 dark:text-blue-400 font-extrabold focus:border-blue-400 outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onSaveInBody}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-primary text-dark-slate font-extrabold text-xs shadow-[0_0_12px_rgba(102,200,28,0.4)] hover:bg-primary/90 cursor-pointer transition-all disabled:opacity-50"
              >
                {saving ? 'Đang lưu...' : 'Lưu Chỉ Số InBody'}
              </button>
            </div>
          </div>
        )}

        {/* InBody Interactive Chart */}
        <InBodyStockChart
          historyPoints={historyPoints}
          metric={chartMetric}
          onMetricChange={onChartMetricChange}
          targetWeight={targetWeight}
          initialWeight={initialWeight}
          currentWeight={inbodyWeight}
        />

        {/* Historical Table */}
        <div className="space-y-4 pt-4 border-t border-white/5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-on-surface">
              Bảng dữ liệu chi tiết
            </h4>

            <div className="flex items-center gap-1.5 p-1 bg-surface-bright/50 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => onChartMetricChange('weight')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  chartMetric === 'weight'
                    ? 'bg-primary text-dark-slate'
                    : 'text-on-surface-variant hover:text-white'
                }`}
              >
                Cân nặng
              </button>
              <button
                type="button"
                onClick={() => onChartMetricChange('fat')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  chartMetric === 'fat'
                    ? 'bg-amber-400 text-dark-slate'
                    : 'text-on-surface-variant hover:text-white'
                }`}
              >
                Body Fat
              </button>
              <button
                type="button"
                onClick={() => onChartMetricChange('muscle')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  chartMetric === 'muscle'
                    ? 'bg-blue-400 text-dark-slate'
                    : 'text-on-surface-variant hover:text-white'
                }`}
              >
                Khối cơ
              </button>
            </div>
          </div>

          <div className="-mx-3 sm:mx-0 px-3 sm:px-0 overflow-x-auto [&&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
            <table className="w-full text-left text-xs min-w-[340px]">
              <thead>
                <tr className="border-b border-white/10 text-on-surface-variant">
                  <th className="py-2.5 px-3 font-semibold">Thời gian</th>
                  <th className="py-2.5 px-3 font-semibold">Cân nặng (Kg)</th>
                  <th className="py-2.5 px-3 font-semibold">Body Fat (%)</th>
                  <th className="py-2.5 px-3 font-semibold">Khối cơ (Kg)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {historyPoints.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-white/40 font-medium">
                      Chưa có lịch sử đo InBody nào được ghi nhận.
                    </td>
                  </tr>
                ) : (
                  [...historyPoints].reverse().map((pt, i) => (
                    <tr key={i} className="hover:bg-white/5 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-on-surface whitespace-nowrap">
                        {pt.displayDate ||
                          (pt.date.includes('T')
                            ? new Date(pt.date).toLocaleDateString('vi-VN')
                            : pt.date)}
                      </td>
                      <td className="py-2.5 px-3 font-extrabold text-primary">{pt.weightKg}</td>
                      <td className="py-2.5 px-3 font-extrabold text-amber-400">
                        {pt.bodyFatPercent}%
                      </td>
                      <td className="py-2.5 px-3 font-extrabold text-blue-400">
                        {pt.muscleMassKg} Kg
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Interactive Before / After Comparison Slider & Photo Manager for PT */}
      <TransformationJourneySlider
        goal={goal || 'MAINTAIN'}
        weightKg={inbodyWeight}
        initialWeightKg={initialWeight ?? inbodyWeight}
        targetWeightKg={targetWeight || 0}
        goalTextMap={{
          LOSE_WEIGHT: 'Giảm mỡ & Tăng cơ',
          GAIN_WEIGHT: 'Tăng cân & Tăng cơ',
          GAIN_MUSCLE: 'Tăng cơ & Giảm mỡ',
          BUILD_MUSCLE: 'Tăng cơ & Giảm mỡ',
          MAINTAIN: 'Duy trì vóc dáng',
          ENDURANCE: 'Sức bền & Thể lực',
        }}
        studentId={studentId}
        isPtView={true}
      />
    </section>
  );
};

export default StudentInbodyTab;
