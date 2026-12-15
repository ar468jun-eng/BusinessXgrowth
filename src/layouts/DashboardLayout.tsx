import React from 'react';
import { Outlet } from 'react-router-dom';
import BottomNavigation from '../navigation/BottomNavigation';

export default function DashboardLayout() {
  return (
    <div className="min-h-screen bg-background text-on-background relative flex flex-col justify-between overflow-x-hidden select-none">
      <div className="flex-grow w-full pb-24 sm:pb-28">
        <Outlet />
      </div>
      <BottomNavigation />
    </div>
  );
}
