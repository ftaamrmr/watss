"use client"

import { useState } from "react"
import { useLocale } from "@/i18n/provider"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"

type Order = {reference: string; state: string | null; ordered_at: string | null}

export function SallaOrders({contactId}: {contactId: string}) {
  const ar = useLocale() === "ar"
  const [orders,setOrders] = useState<Order[] | null>(null)
  const [loading,setLoading] = useState(false)
  const [failed,setFailed] = useState(false)
  async function load() {
    setLoading(true)
    setFailed(false)
    setOrders(null)
    try {
      const {data,error} = await createClient().rpc("salla_contact_orders",{p_contact:contactId})
      if (error) throw error
      setOrders(data ?? [])
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }
  return <section className="space-y-2 border-t pt-3 text-sm">
    <Button variant="outline" className="w-full" disabled={loading} onClick={load}>
      {loading ? "…" : ar ? "عرض آخر طلبات سلة" : "View recent Salla orders"}
    </Button>
    {failed && <p role="alert">{ar ? "تعذّر جلب الطلبات" : "Could not fetch orders"}</p>}
    {orders && <p className="text-xs text-muted-foreground">{orders.length
      ? ar ? "تطابق رقم الهاتف فقط. تحقق من الهوية قبل مشاركة التفاصيل." : "Phone match only. Verify identity before sharing."
      : ar ? "لا توجد طلبات متزامنة متاحة لهذا الرقم." : "No synced orders available for this phone."}</p>}
    {orders?.map((order,i) => <div key={i} className="rounded-lg bg-muted p-2">
      <bdi>#{order.reference}</bdi> · {order.state || "—"}
      <div className="text-xs">{order.ordered_at?.slice(0,10)}</div>
    </div>)}
  </section>
}
