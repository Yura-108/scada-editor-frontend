'use client';
import dynamic from 'next/dynamic';

// Локальные даты фильтров зависят от часового пояса браузера.
export default dynamic(() => import('./ActionsClient'), { ssr: false });
