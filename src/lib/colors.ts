/** Names for what the code says. Their colors are the `--code-*` of `app.css`. */
import { tagHighlighter, tags } from '@lezer/highlight';

export const codeColors = tagHighlighter([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword, tags.self], class: 'tok-keyword' },
  { tag: [tags.string, tags.special(tags.string), tags.character, tags.attributeValue, tags.inserted], class: 'tok-string' },
  { tag: [tags.regexp, tags.escape], class: 'tok-regexp' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.constant(tags.variableName), tags.unit, tags.color], class: 'tok-constant' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.function(tags.definition(tags.variableName)), tags.macroName, tags.attributeName], class: 'tok-function' },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.definition(tags.typeName), tags.standard(tags.typeName)], class: 'tok-type' },
  { tag: [tags.tagName, tags.propertyName, tags.definition(tags.propertyName)], class: 'tok-tag' },
  { tag: [tags.operator, tags.derefOperator, tags.compareOperator, tags.logicOperator, tags.arithmeticOperator, tags.definitionOperator], class: 'tok-operator' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment, tags.meta], class: 'tok-comment' },
  { tag: [tags.deleted, tags.invalid], class: 'tok-deleted' },
]);
