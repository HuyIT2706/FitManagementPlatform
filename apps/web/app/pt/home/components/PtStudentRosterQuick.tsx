/* eslint-disable @next/next/no-img-element */
'use client';

import Link from 'next/link';
import type { PTStudentSummary } from '@repo/types';
import type { PtStudentRosterQuickProps } from '../../../../interface';

import { getAvatarUrl } from '../../../../utils/avatar';
import { prefetchPtStudentDetail } from '../../../../hooks/swr';

const PtStudentRosterQuick = ({ students }: PtStudentRosterQuickProps) => {
  const studentList = students || [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h3 className="font-headline-md font-bold text-xl text-on-surface">Danh sách học viên</h3>
        <Link href="/pt/students" className="text-xs text-primary font-bold hover:underline">
          Xem tất cả
        </Link>
      </div>

      <div className="space-y-3">
        {studentList.map((student: PTStudentSummary) => {
          const avatar = getAvatarUrl(student.avatarUrl);

          return (
            <div
              key={student.id}
              className="bento-card rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-outline-variant/30 space-y-3"
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden border border-slate-200 dark:border-white/10 shrink-0">
                    <img src={avatar} alt={student.fullName} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-on-surface text-sm truncate">{student.fullName}</h4>
                    <span className="text-xs text-on-surface-variant font-medium truncate block">
                      {student.packageName}
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="font-bold text-sm text-primary block">
                    {student.remainingSessions}/{student.totalSessions}
                  </span>
                  <span className="text-[10px] text-on-surface-variant">Buổi còn lại</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/5 flex items-center justify-center">
                <Link
                  href={`/pt/students/${student.id}`}
                  onMouseEnter={() => prefetchPtStudentDetail(student.id)}
                  onFocus={() => prefetchPtStudentDetail(student.id)}
                  className="text-primary text-xs font-semibold hover:underline cursor-pointer"
                >
                  Xem chi tiết
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PtStudentRosterQuick;
