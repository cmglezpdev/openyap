// Parts of the keys page: rename, replace, delete, where a key is used.
const { h, icon, store } = UI2
const MD = UI2.md

const change = (ref, patch) =>
  store.set(
    'keys',
    store.get('keys').map((key) => (key.ref === ref ? { ...key, ...patch } : key)),
  )

// The name, which turns into a field. node.edit() starts.
MD.keyName = (key) => {
  const label = h('span.truncate', key.name)

  const edit = UI2.button({
    icon: 'pencil',
    variant: 'ghost',
    size: 'icon-2xs',
    ariaLabel: `Rename ${key.name}`,
    tooltip: 'Rename',
    class: 'md-pencil',
    onClick: () => start(),
  })

  const node = h('span.md-keyname', label, edit)

  function start() {
    let done = false

    const input = UI2.input({
      value: key.name,
      label: 'Key name',
      attrs: { maxlength: 60, class: 'input md-rename' },
    })

    const finish = (save) => {
      if (done) return

      const name = input.value.trim()

      const taken = store
        .get('keys')
        .some((item) => item.ref !== key.ref && item.name.toLowerCase() === name.toLowerCase())

      if (save && name && taken) {
        input.setAttribute('aria-invalid', 'true')
        MD.toast('Another key has this name', { type: 'error' })

        return
      }

      done = true
      node.replaceChildren(label, edit)
      if (!save || !name || name === key.name) return edit.focus({ preventScroll: true })

      const before = key.name

      change(key.ref, { name })

      MD.toast(`Renamed to ${name}`, {
        icon: 'pencil',
        action: { label: 'Undo', onClick: () => change(key.ref, { name: before }) },
      })
    }

    input.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Enter') finish(true)
      if (event.key === 'Escape') finish(false)
    })

    input.addEventListener('blur', () => finish(true))
    node.replaceChildren(input)
    input.focus()
    input.select()
  }

  label.addEventListener('dblclick', start)
  node.edit = start

  return node
}

MD.keyUses = (key, ctx, { empty = 'Not used' } = {}) => {
  const roles = MD.usedBy(key)

  return h(
    'span.md-uses',
    roles.map((role) =>
      UI2.tooltip(
        h(
          'button.badge.md-usebadge.press',
          { type: 'button', 'data-variant': 'secondary', onclick: () => ctx.navigate(role.id) },
          icon(role.icon),
          role.name,
        ),
        `Open ${role.name}`,
      ),
    ),
    !roles.length && h('span.md-unused', empty),
  )
}

MD.replaceSecret = (key) => {
  const error = h('span.field-error', { hidden: true, role: 'alert' })

  const input = UI2.input({
    type: 'password',
    label: 'New key',
    placeholder: 'Paste the new key',
    onEnter: () => save(),
    attrs: { 'data-autofocus': true },
  })

  let shut = null

  const save = () => {
    const secret = input.value.trim()

    error.hidden = secret.length >= 5
    error.textContent = 'Enter at least 5 characters'
    if (!error.hidden) return input.setAttribute('aria-invalid', 'true')

    change(key.ref, { lastFour: secret.slice(-4) })
    shut()
    MD.toast(`${key.name} now ends in ${secret.slice(-4)}`, { type: 'success' })
  }

  const handle = UI2.dialog({
    title: `Replace ${key.name}`,
    description:
      'The name and the models that use it stay. The old key is deleted from the Keychain.',
    body: h('div.field', h('span.label', 'New key'), input, error),
    footer: (close) => {
      shut = close

      return [
        UI2.button({ label: 'Cancel', variant: 'outline', onClick: () => close() }),
        UI2.button({ label: 'Replace', onClick: save }),
      ]
    },
  })

  return handle
}

MD.deleteKey = (key) => {
  const roles = MD.usedBy(key)

  const others = store
    .get('keys')
    .filter(
      (item) =>
        item.ref !== key.ref && item.provider === key.provider && item.baseUrl === key.baseUrl,
    )

  let next = others[0]?.ref || null
  let shut = null

  const apply = () => {
    const before = {
      keys: store.get('keys'),
      sttKey: store.get('sttKey'),
      cleanupKey: store.get('cleanupKey'),
    }

    for (const role of roles) store.set(role.key, next)

    store.set(
      'keys',
      before.keys.filter((item) => item.ref !== key.ref),
    )

    shut?.()

    MD.toast(`${key.name} deleted`, {
      icon: 'trash-2',
      action: {
        label: 'Undo',
        onClick: () => {
          store.set('keys', before.keys)
          store.set('sttKey', before.sttKey)
          store.set('cleanupKey', before.cleanupKey)
        },
      },
    })
  }

  if (!roles.length) return apply()

  const names = roles.map((role) => role.name).join(' and ')

  UI2.dialog({
    alert: true,
    title: `Delete ${key.name}?`,
    description: others.length
      ? `${names} use${roles.length > 1 ? '' : 's'} this key. Choose the key to use instead.`
      : `${names} use${roles.length > 1 ? '' : 's'} this key and stop${roles.length > 1 ? '' : 's'} working until you choose another one.`,
    body: others.length
      ? UI2.select({
          label: 'Use instead',
          value: next,
          width: '100%',
          options: others.map((item) => ({
            value: item.ref,
            label: item.name,
            logo: MD.providerLogo(item),
            hint: MD.mask(item),
          })),
          onChange: (value) => (next = value),
        })
      : undefined,
    footer: (close) => {
      shut = close

      return [
        UI2.button({
          label: 'Cancel',
          variant: 'outline',
          onClick: () => close(),
          attrs: { 'data-autofocus': true },
        }),
        UI2.button({
          label: others.length ? 'Switch and delete' : 'Delete',
          variant: 'destructive',
          onClick: apply,
        }),
      ]
    },
  })
}

MD.keyMenu = (key, node) => {
  const button = UI2.button({
    icon: 'ellipsis',
    variant: 'ghost',
    size: 'icon-sm',
    ariaLabel: `Actions for ${key.name}`,
  })

  button.addEventListener('click', () =>
    UI2.menu(
      button,
      [
        { label: 'Rename', icon: 'pencil', onSelect: () => setTimeout(() => node().edit(), 0) },
        { label: 'Replace key…', icon: 'refresh-cw', onSelect: () => MD.replaceSecret(key) },
        ...(['sttKey', 'cleanupKey'].some((field) => store.get(field) !== key.ref) ? ['-'] : []),
        ...Object.values(MD.roles)
          .filter((role) => store.get(role.key) !== key.ref)
          .map((role) => ({
            label: `Use for ${role.name}`,
            icon: role.icon,
            onSelect: () => MD.useKey(role.id, key.ref),
          })),
        '-',
        {
          label: 'Delete',
          icon: 'trash-2',
          variant: 'destructive',
          onSelect: () => MD.deleteKey(key),
        },
      ],
      { align: 'end' },
    ),
  )

  return button
}

MD.keysEmpty = (onAdd) =>
  UI2.empty({
    icon: 'key-round',
    title: 'No API keys yet',
    description: 'One key from Vercel AI Gateway is enough for speech to text and cleanup.',
    actions: UI2.button({ label: 'Add key', icon: 'plus', onClick: onAdd }),
  })

MD.keyDates = (key) => [
  `Added ${UI2.fmt.dateYear(key.createdAt.slice(0, 10))}`,
  key.lastUsed ? `Used ${MD.rel(key.lastUsed).toLowerCase()}` : 'Never used',
]
