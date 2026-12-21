'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ResetPasswordPage() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== form.get('confirm')) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { error } = await createClient().auth.updateUser({ password });
      if (error) {
        setError(error.message);
        return;
      }
      window.location.replace('/dashboard');
    } catch {
      setError('Connection failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <form
        onSubmit={save}
        className="bg-card w-full max-w-md space-y-5 rounded-xl border p-6"
      >
        <h1 className="text-xl font-semibold">Reset password</h1>
        <label className="block">
          New password (at least 8 characters)
          <Input
            type="password"
            name="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
        <label className="block">
          Confirm password
          <Input
            type="password"
            name="confirm"
            autoComplete="new-password"
            required
          />
        </label>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save password'}
        </Button>
        <Link className="block text-sm underline" href="/forgot-password">
          Request a new link
        </Link>
      </form>
    </main>
  );
}
