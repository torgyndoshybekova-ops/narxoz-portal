import { redirect } from 'next/navigation'

// /nurse → очередь вызовов
export default function NurseIndex() {
  redirect('/nurse/calls')
}
