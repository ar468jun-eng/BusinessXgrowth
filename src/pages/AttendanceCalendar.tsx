import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Attendance, Worker } from '../types';
import { attendanceService, workerService } from '../services/supabase';
import { useAuth } from '../providers/AuthProvider';
import DailyAttendanceRegister from '../components/DailyAttendanceRegister';
import WeeklyWorkingHoursChart from '../components/WeeklyWorkingHoursChart';

interface AttendanceCalendarProps {
  userId?: string;
  role: 'admin' | 'worker';
}

export default function AttendanceCalendar({ userId, role }: AttendanceCalendarProps) {
  const { businessCode, user } = useAuth();
  const navigate = useNavigate();
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const [history, setHistory] = useState<Attendance[]>([]);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [isLoading, setIsLoading] = useState(true);
  const [activeView, setActiveView] = useState<'register' | 'calendar' | 'weekly_chart'>('register');

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  // Fetch list of workers if admin
  useEffect(() => {
    const fetchWorkers = async () => {
      if (role === 'admin') {
        try {
          const bCode = businessCode || user?.businessCode || '';
          if (!bCode) {
            setWorkers([]);
            setSelectedWorkerId('');
            return;
          }
          const list = await workerService.getByBusiness(bCode);
          setWorkers(list);
          if (list.length > 0) {
            setSelectedWorkerId(list[0].id);
          } else {
            setSelectedWorkerId('');
          }
        } catch (err) {
          console.error('Error fetching business workers:', err);
        }
      } else if (role === 'worker' && userId) {
        setSelectedWorkerId(userId);
      }
    };
    fetchWorkers();
  }, [role, businessCode, userId, user]);

  // Fetch attendance records for the selected worker
  useEffect(() => {
    const fetchHistory = async () => {
      if (!selectedWorkerId) return;
      try {
        setIsLoading(true);
        const data = await attendanceService.getByWorker(selectedWorkerId);
        setHistory(data);
      } catch (err) {
        console.error('Error fetching attendance history:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchHistory();
  }, [selectedWorkerId]);

  // Handle Month Navigation
  const handlePrevMonth = () => {
    setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Dynamic Calendar Calculation
  const totalDays = new Date(year, month + 1, 0).getDate();
  const daysInMonth = Array.from({ length: totalDays }, (_, i) => i + 1);
  const firstDayIndex = new Date(year, month, 1).getDay();
  const calendarPadding = Array.from({ length: firstDayIndex });

  const formatDateStr = (dayNum: number) => {
    const y = currentDate.getFullYear();
    const m = String(currentDate.getMonth() + 1).padStart(2, '0');
    const d = String(dayNum).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const getDayStatus = (dayNum: number) => {
    const dateStr = formatDateStr(dayNum);
    const rec = history.find(a => a.date === dateStr);
    if (!rec) return 'None';
    return rec.status;
  };

  const sortedHistory = [...history].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <motion.div 
      className="bg-background text-on-background min-h-screen pb-32 select-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* Top App Bar */}
      <header className="fixed top-0 w-full z-50 bg-surface flex justify-between items-center h-16 px-margin-mobile shadow-sm">
        <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">
          {role === 'admin' && activeView === 'register'
            ? 'Daily Attendance Register'
            : role === 'admin' && activeView === 'weekly_chart'
            ? 'Weekly Working Hours Summary'
            : 'Attendance Calendar'}
        </h1>
        <button 
          onClick={() => {
            if (role === 'admin' && activeView === 'register') {
              window.location.reload();
            } else if (selectedWorkerId) {
              attendanceService.getByWorker(selectedWorkerId).then(setHistory);
            }
          }}
          className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-primary">sync</span>
        </button>
      </header>

      <main className="mt-20 px-margin-mobile space-y-lg max-w-screen-md mx-auto">
        
        {/* Modern Segmented Button Switcher for Admin */}
        {role === 'admin' && (
          <section className="grid grid-cols-3 bg-surface-container-low p-1 rounded-2xl border border-outline-variant/10 shadow-sm gap-1">
            <button
              onClick={() => setActiveView('register')}
              className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeView === 'register'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/40'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">view_list</span>
              <span className="hidden sm:inline">Daily Register</span>
              <span className="sm:hidden">Register</span>
            </button>
            <button
              onClick={() => setActiveView('weekly_chart')}
              className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeView === 'weekly_chart'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/40'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">bar_chart</span>
              <span className="hidden sm:inline">Weekly Hours</span>
              <span className="sm:hidden">Hours</span>
            </button>
            <button
              onClick={() => setActiveView('calendar')}
              className={`py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeView === 'calendar'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/40'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">calendar_month</span>
              <span className="hidden sm:inline">Calendar View</span>
              <span className="sm:hidden">Calendar</span>
            </button>
          </section>
        )}

        {role === 'admin' && activeView === 'register' ? (
          <DailyAttendanceRegister businessCode={businessCode || user?.businessCode || ''} />
        ) : role === 'admin' && activeView === 'weekly_chart' ? (
          <WeeklyWorkingHoursChart
            businessCode={businessCode || user?.businessCode || ''}
            onWorkerClick={(wId) => {
              setSelectedWorkerId(wId);
              setActiveView('calendar');
            }}
          />
        ) : (
          <>
            {/* Admin Employee Selector */}
            {role === 'admin' && workers.length > 0 && (
              <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-2">
                <label className="text-xs text-on-surface-variant font-bold block uppercase tracking-wider">Select Employee</label>
                <div className="relative">
                  <select
                    value={selectedWorkerId}
                    onChange={(e) => setSelectedWorkerId(e.target.value)}
                    className="w-full bg-surface border border-outline-variant/40 rounded-xl py-2.5 px-3 text-sm font-semibold focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary appearance-none cursor-pointer text-on-surface"
                  >
                    {workers.map(w => (
                      <option key={w.id} value={w.id}>
                        {w.fullName} ({w.paymentType})
                      </option>
                    ))}
                  </select>
                  <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-on-surface-variant text-[20px]">
                    keyboard_arrow_down
                  </span>
                </div>
              </section>
            )}

        {/* Month Selector */}
        <section className="flex justify-between items-center bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm">
          <button 
            onClick={handlePrevMonth}
            className="p-2 hover:bg-surface-container rounded-full cursor-pointer text-primary"
          >
            <span className="material-symbols-outlined">chevron_left</span>
          </button>
          <div className="flex items-center gap-xs">
            <span className="material-symbols-outlined text-primary text-[20px]">calendar_month</span>
            <span className="font-title-md text-on-surface font-bold">
              {months[month]} {year}
            </span>
          </div>
          <button 
            onClick={handleNextMonth}
            className="p-2 hover:bg-surface-container rounded-full cursor-pointer text-primary"
          >
            <span className="material-symbols-outlined">chevron_right</span>
          </button>
        </section>

        {/* Calendar Grid */}
        <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm">
          {/* Days of week header */}
          <div className="grid grid-cols-7 gap-xs text-center border-b border-outline-variant/20 pb-3">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, idx) => (
              <span key={idx} className="font-label-sm text-on-surface-variant font-bold text-[11px] uppercase tracking-wider">
                {day}
              </span>
            ))}
          </div>

          {/* Days grid */}
          <div className="grid grid-cols-7 gap-y-sm gap-x-xs text-center pt-3">
            {calendarPadding.map((_, i) => (
              <div key={`pad-${i}`} className="h-10"></div>
            ))}
            
            {daysInMonth.map((day) => {
              const status = getDayStatus(day);
              let statusBg = 'hover:bg-primary/5';
              let dotColor = '';

              if (status === 'Present') {
                statusBg = 'bg-emerald-50 text-[#1b5e20] hover:bg-emerald-100';
                dotColor = 'bg-emerald-500';
              } else if (status === 'Absent') {
                statusBg = 'bg-rose-50 text-[#b71c1c] hover:bg-rose-100';
                dotColor = 'bg-rose-500';
              } else if (status === 'Half Day' || status === 'HalfDay') {
                statusBg = 'bg-amber-50 text-[#e65100] hover:bg-amber-100';
                dotColor = 'bg-amber-500';
              } else if (status === 'Leave') {
                statusBg = 'bg-sky-50 text-[#01579b] hover:bg-sky-100';
                dotColor = 'bg-sky-500';
              } else if (status === 'Holiday') {
                statusBg = 'bg-purple-50 text-[#4a148c] hover:bg-purple-100';
                dotColor = 'bg-purple-500';
              }

              return (
                <div key={day} className="flex flex-col items-center justify-center h-12">
                  <div className={`w-9 h-9 rounded-full flex flex-col items-center justify-center transition-all cursor-pointer font-body-md text-xs font-semibold relative ${statusBg}`}>
                    <span>{day}</span>
                    {dotColor && <span className={`w-1.5 h-1.5 rounded-full absolute bottom-1 ${dotColor}`}></span>}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Key Legend Row */}
          <div className="flex flex-wrap gap-md justify-center border-t border-outline-variant/20 pt-lg mt-md">
            <div className="flex items-center gap-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              <span className="font-label-sm text-on-surface-variant text-[11px] font-bold">Present</span>
            </div>
            <div className="flex items-center gap-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
              <span className="font-label-sm text-on-surface-variant text-[11px] font-bold">Absent</span>
            </div>
            <div className="flex items-center gap-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
              <span className="font-label-sm text-on-surface-variant text-[11px] font-bold">Half Day</span>
            </div>
            <div className="flex items-center gap-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500"></span>
              <span className="font-label-sm text-on-surface-variant text-[11px] font-bold">Leave</span>
            </div>
            <div className="flex items-center gap-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
              <span className="font-label-sm text-on-surface-variant text-[11px] font-bold">Holiday</span>
            </div>
          </div>
        </section>

        {/* Shift Details History Logs */}
        <section className="space-y-md">
          <div className="flex justify-between items-center">
            <h3 className="font-title-lg text-on-surface font-bold text-base md:text-lg">Detailed Logs</h3>
            <span className="font-label-sm text-outline-variant font-bold text-xs">All records</span>
          </div>

          {isLoading ? (
            <div className="py-8 flex justify-center text-outline">
              <span className="material-symbols-outlined animate-spin text-primary">progress_activity</span>
            </div>
          ) : sortedHistory.length === 0 ? (
            <div className="text-center py-12 bg-surface-container-lowest rounded-3xl border border-outline-variant/20 p-8 space-y-3">
              <div className="w-16 h-16 bg-surface-container rounded-full flex items-center justify-center mx-auto text-on-surface-variant">
                <span className="material-symbols-outlined text-3xl">calendar_today</span>
              </div>
              <div className="space-y-1">
                <h3 className="font-title-md text-on-surface font-bold text-sm">No Attendance Records Found</h3>
                <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
                  You don't have any shift records logged for this filter. Perform a shift clock-in on your dashboard or request an attendance correction to register your hours.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-sm">
              {sortedHistory.map((record, idx) => {
                const isPresent = record.status === 'Present';
                const isHalfDay = record.status === 'Half Day' || record.status === 'HalfDay';
                const isLeave = record.status === 'Leave';
                const isHoliday = record.status === 'Holiday';
                
                let badgeClass = 'bg-rose-50 text-rose-800';
                if (isPresent) badgeClass = 'bg-emerald-50 text-emerald-800';
                else if (isHalfDay) badgeClass = 'bg-amber-50 text-amber-800';
                else if (isLeave) badgeClass = 'bg-sky-50 text-sky-800';
                else if (isHoliday) badgeClass = 'bg-purple-50 text-purple-800';

                return (
                  <div 
                    key={record.id || idx} 
                    className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/10 flex items-center justify-between shadow-sm"
                  >
                    <div className="space-y-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-title-md text-on-surface font-bold text-sm md:text-base">
                          {record.date}
                        </h4>
                        <span className={`px-2 py-0.5 rounded-full font-label-sm uppercase tracking-tight text-[9px] font-bold ${badgeClass}`}>
                          {record.status}
                        </span>
                        {(record.autoCheckedOut || record.managerNotes?.includes('Auto Checked Out')) && (
                          <span className="px-2 py-0.5 rounded-full font-label-sm uppercase tracking-tight text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            Completed (Auto Checkout)
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-sm font-label-sm text-on-surface-variant text-xs">
                        <span>Check-in: <strong className="text-on-surface">{record.checkIn || '--:--'}</strong></span>
                        <span className="text-outline">•</span>
                        <span>Check-out: <strong className="text-on-surface">{record.checkOut || '--:--'}</strong></span>
                      </div>
                    </div>

                    <div className="text-right flex flex-col items-end gap-1">
                      <span className="font-body-lg text-primary font-bold text-sm">{record.totalDuration || '—'}</span>
                      <p className="text-outline-variant text-[10px] uppercase font-bold tracking-wider mb-1">Shift Hours</p>
                      {role === 'worker' && (
                        <button
                          onClick={() => {
                            navigate('/worker/corrections', {
                              state: {
                                prefilledDate: record.date,
                                prefilledCheckIn: record.checkIn,
                                prefilledCheckOut: record.checkOut,
                                attendanceId: record.id
                              }
                            });
                          }}
                          className="text-[11px] font-bold text-primary bg-primary/5 hover:bg-primary/10 px-2.5 py-1.5 rounded-full flex items-center gap-1 transition-colors cursor-pointer border border-primary/10 active:scale-95"
                        >
                          <span className="material-symbols-outlined text-[14px]">edit_calendar</span>
                          <span>Request Correction</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
          </>
        )}

      </main>
    </motion.div>
  );
}
