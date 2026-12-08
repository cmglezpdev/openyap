import { dictionaryLimits } from './limits'

/** What the dictionary answers when an edit breaks one of its rules. */
export const dictionaryErrors = {
  emptyWord: 'Enter a word',
  longWord: `Keep each entry to ${dictionaryLimits.wordLength} characters or fewer`,
  wordTaken: (word: string) => `${word} is already here`,
  full: `The dictionary holds up to ${dictionaryLimits.words} entries`,
  emptySectionName: 'Enter a section name',
  longSectionName: `Keep section names to ${dictionaryLimits.sectionNameLength} characters or fewer`,
  sectionNameTaken: 'A section with that name already exists',
  sectionIdTaken: 'Section ids must be unique',
  generalMissing: 'General is required',
  generalRenamed: 'General cannot be renamed',
} as const
