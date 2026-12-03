'use client';

import Link from 'next/link';
import { useAuthStore } from '@/store/useAuthStore';
import { ShieldAlert, ShoppingBag, Layers, ArrowRight } from 'lucide-react';

export default function StoreStockRestrictedPage() {
  const { store, user } = useAuthStore();
  const isAdmin = user?.role === 'admin';

  return (
    <div className="flex min-h-[65vh] items-center justify-center p-4 animate-fade-in">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-sm border border-slate-100 text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {isAdmin ? (
            <Layers className="h-8 w-8 stroke-[2px]" />
          ) : (
            <ShieldAlert className="h-8 w-8 stroke-[2px]" />
          )}
        </div>

        <div className="space-y-2">
          <h2 className="font-display text-2xl font-black text-slate-900">
            {isAdmin ? 'Stock Moved to Admin Portal' : 'Stock Control Managed by Admin'}
          </h2>
          <p className="text-xs font-semibold text-slate-500 leading-relaxed">
            {isAdmin
              ? 'Category inventory stock updates for all outlets are now managed centrally from the Super Admin Stock Control hub.'
              : 'Category stock updates have been disabled for store accounts. Please contact the Super Admin to update category stock levels for this outlet.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {isAdmin ? (
            <Link
              href={store?.id ? `/admin/stock?store=${store.id}` : '/admin/stock'}
              className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 rounded-2xl bg-primary hover:bg-primary-dark px-6 py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-primary/20 transition-all"
            >
              <span>Open Admin Stock Control</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              href={store?.id ? `/store/${store.id}/pos` : '/login'}
              className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 rounded-2xl bg-primary hover:bg-primary-dark px-6 py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-primary/20 transition-all"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Back to POS Counter</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
