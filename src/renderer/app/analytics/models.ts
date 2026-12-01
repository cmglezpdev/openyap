const spelled: Record<string, string> = { gpt: 'GPT', mai: 'MAI', stt: 'STT', glm: 'GLM' }

/** A readable name from a model id, because a request keeps only the id. */
export function modelName(id: string): string {
  const words = id
    .slice(id.lastIndexOf('/') + 1)
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) =>
      /^v?\d/.test(word) ? word : (spelled[word] ?? word.charAt(0).toUpperCase() + word.slice(1)),
    )

  return words.join(' ').replace(/^GPT (\d)/, 'GPT-$1') || id
}
