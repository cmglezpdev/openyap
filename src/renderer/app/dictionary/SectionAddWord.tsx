import { useId, useState } from 'react'
import { PlusIcon } from 'lucide-react'
import type { DictionarySection } from '@shared/dictionary/dictionary'
import { fold, isList, wordProblem } from '@shared/dictionary/words'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { WordTag } from '@/components/ui/word-tag'

export function SectionAddWord({
  section,
  words,
  onAdd,
}: {
  section: DictionarySection
  words: string[]
  onAdd: (text: string) => string
}) {
  const hintId = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const duplicate = words.find((word) => fold(word) === fold(text.trim()))

  const hint =
    error ||
    (text.trim() && !isList(text) && wordProblem(text.trim())) ||
    (duplicate ? `Already here as ${duplicate}` : '')

  function add(value: string) {
    const problem = onAdd(value)

    setError(problem)
    if (!problem) setText('')
  }

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        add(text)
      }}
    >
      <WordTag variant="add">
        <PlusIcon />
        <Input
          variant="chip"
          aria-label={`Add word to ${section.name}`}
          aria-describedby={hint ? hintId : undefined}
          aria-invalid={!!error}
          placeholder="Add word"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              setText('')
              setError('')
            }
          }}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData('text')

            if (isList(pasted)) {
              event.preventDefault()
              add(pasted)
            }
          }}
        />
      </WordTag>
      {hint && (
        <FieldError className="w-full" id={hintId} role={error ? 'alert' : 'status'}>
          {hint}
        </FieldError>
      )}
    </form>
  )
}
