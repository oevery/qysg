import './page.css'

if (document.location.protocol === 'file:') {
  document.querySelectorAll('a[data-file]').forEach((link) => {
    link.href = link.dataset.file
  })
}
const status = document.querySelector('.copy-status')
let timer
let activeButton
function reset() {
  clearTimeout(timer)
  status.textContent = ''
  status.classList.remove('error')
  if (activeButton) {
    activeButton.classList.remove('copied')
    activeButton = null
  }
}
document.querySelectorAll('[data-copy-link]').forEach((button) => {
  const input = button.parentElement.querySelector('input')
  input.hidden = true
  button.addEventListener('click', async () => {
    reset()
    activeButton = button
    try {
      await navigator.clipboard.writeText(input.value)
      if (activeButton !== button)
        return
      input.hidden = true
      button.classList.add('copied')
      status.textContent = '已复制导入链接'
      timer = setTimeout(reset, 2500)
    }
    catch {
      if (activeButton !== button)
        return
      input.hidden = false
      input.after(status)
      status.classList.add('error')
      input.focus()
      input.select()
      status.textContent = '无法自动复制，请手动复制上方链接。'
      status.scrollIntoView({ block: 'nearest' })
      timer = setTimeout(reset, 6000)
    }
  })
})
