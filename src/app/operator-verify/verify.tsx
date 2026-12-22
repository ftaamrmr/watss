"use client"

import { useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export default function Verify() {
  const [factor, setFactor] = useState("")
  const [secret, setSecret] = useState("")
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function run(code: string) {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      const mfa = createClient().auth.mfa
      if (factor) {
        const verified = await mfa.challengeAndVerify({ factorId: factor, code })
        if (verified.error) throw verified.error
        window.location.replace("/admin")
        return
      }
      const factors = await mfa.listFactors()
      if (factors.error) throw factors.error
      if (factors.data.totp.length) {
        setFactor(factors.data.totp[0].id)
        return
      }
      // Never allow a password-only session to replace an existing second factor.
      if (factors.data.all.some(f => f.status === "verified")) throw new Error()
      const enrolled = await mfa.enroll({ factorType: "totp", issuer: "Watss" })
      if (enrolled.error) throw enrolled.error
      setSecret(enrolled.data.totp.secret)
      setFactor(enrolled.data.id)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return <main dir="rtl" lang="ar" className="mx-auto max-w-md space-y-5 px-5 py-16">
    <h1 className="text-2xl font-semibold">التحقق الثنائي لمسؤول المنصة</h1>
    {!factor ? <>
      <p>استخدم تطبيق المصادقة على هاتفك. عند التسجيل لأول مرة سيظهر مفتاح الإعداد هنا.</p>
      <Button disabled={busy} onClick={() => run("")}>متابعة</Button>
    </> : <form className="space-y-4" onSubmit={e => {
      e.preventDefault()
      void run(String(new FormData(e.currentTarget).get("code")))
    }}>
      {secret && <p>أضف هذا المفتاح يدويًا في تطبيق المصادقة ولا تشاركه مع أحد.
        <code dir="ltr" className="block break-all rounded bg-muted p-3">{secret}</code></p>}
      <label htmlFor="code">رمز تطبيق المصادقة</label>
      <Input id="code" name="code" dir="ltr" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required />
      <Button disabled={busy}>تحقق</Button>
    </form>}
    {failed && <p role="alert">تعذّر التحقق. راجع الرمز وإعدادات المصادقة ثم أعد المحاولة.</p>}
  </main>
}
