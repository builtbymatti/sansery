/** The one dialog and the menus. */
import { $, all, btn, on } from './dom'

export const dialog = () => $<HTMLDialogElement>('#dialog')
export function closeMenus() {
  for (const el of all('.menu')) el.hidden = true
  for (const el of all('[aria-haspopup]')) el.setAttribute('aria-expanded', 'false')
}
export function modal(
  title: string,
  html: string,
  action = '',
  submit?: () => void | Promise<void>,
  kind = '',
  after = '',
) {
  closeMenus()
  const box = dialog()
  box.className = kind
  box.innerHTML = `<form><div class="dialog-head"><h2 id="modal-title" tabindex="-1"${html.includes('autofocus') ? '' : ' autofocus'}>${title}</h2>${btn('dismiss', 'close', 'Close')}</div>${html}<p id="error" role="alert"></p>${
    action ? `<button id="submit" class="primary" type="submit">${action}</button>` : ''
  }${after}</form>`
  for (const b of all<HTMLButtonElement>('button:not(#submit)', box)) b.type = 'button'
  on('#dismiss', () => box.close())
  const form = $<HTMLFormElement>('form', box)
  form.oninput = () => ($('#error').textContent = '')
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (!submit) return
    const b = $<HTMLButtonElement>('#submit')
    b.disabled = true
    $('#error').textContent = ''
    try {
      await submit()
      if (box.contains(form)) box.close()
    } catch (err) {
      if (box.contains(form))
        $('#error').textContent =
          err instanceof SyntaxError
            ? 'This is not readable as a design. Check the brackets and commas.'
            : err instanceof Error
              ? err.message
              : 'Please check the design.'
    } finally {
      b.disabled = false
      if (b.isConnected) b.textContent = action
    }
  }
  if (!box.open) box.showModal()
}
