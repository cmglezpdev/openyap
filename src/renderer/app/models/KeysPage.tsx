import { KeyRound } from 'lucide-react'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

export function KeysPage() {
  return (
    <Empty className="min-h-75">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <KeyRound />
        </EmptyMedia>
        <EmptyTitle>API keys are not built yet</EmptyTitle>
        <EmptyDescription>Add a key from Speech to text or Cleanup.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
