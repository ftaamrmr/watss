import { redirect } from "next/navigation"
import { isPlatformAdmin, verifiedOperatorSession } from "@/lib/admin"
import { createClient } from "@/lib/supabase/server"
import Verify from "./verify"

export default async function OperatorVerification() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect("/login")
  if (!(await isPlatformAdmin(user.id))) redirect("/dashboard")
  if (await verifiedOperatorSession(client)) redirect("/admin")
  return <Verify />
}
