"use client"

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type FormEvent,
} from "react"
import { Eye, EyeOff, Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { displayNameLimit, normalizeDisplayName } from "@/lib/display-name"

export type AccountStep =
  | "sign-in"
  | "sign-up"
  | "verify"
  | "resend"
  | "verified"
  | "request-reset"
  | "reset-password"
  | "reset-invalid"
  | "reset-done"
type AccountField = "name" | "email" | "password" | "repeat"
type AccountErrors = Partial<Record<AccountField, string>>

export const sessionChannel = "couples-session"

export function notifySessionChange() {
  if (typeof BroadcastChannel === "undefined") return
  const channel = new BroadcastChannel(sessionChannel)
  channel.postMessage("recheck")
  channel.close()
}

const titles: Record<AccountStep, string> = {
  "sign-in": "Вход",
  "sign-up": "Создание аккаунта",
  verify: "Проверьте почту",
  resend: "Проверьте почту",
  verified: "Почта подтверждена",
  "request-reset": "Восстановление пароля",
  "reset-password": "Новый пароль",
  "reset-invalid": "Восстановление пароля",
  "reset-done": "Пароль обновлён",
}

const passwordLengthHint = "Используйте от 12 до 128 символов"
const actions: Partial<Record<AccountStep, string>> = {
  "sign-in": "Войти",
  "sign-up": "Создать аккаунт",
  "request-reset": "Отправить ссылку для сброса",
  "reset-password": "Сохранить новый пароль",
  resend: "Запросить письмо",
}

function PasswordInput({
  visibilityLabel,
  ...props
}: Omit<ComponentProps<typeof Input>, "type" | "className"> & {
  visibilityLabel: string
}) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? "text" : "password"}
        className="pr-12"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute inset-y-0 right-0"
        disabled={props.disabled}
        aria-controls={props.id}
        aria-label={`${visible ? "Скрыть" : "Показать"} ${visibilityLabel}`}
        onClick={() => setVisible((value) => !value)}
      >
        <Icon aria-hidden="true" />
      </Button>
    </div>
  )
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )
  const isDark = mounted && resolvedTheme === "dark"

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11 rounded-full"
      aria-label={isDark ? "Включить светлую тему" : "Включить тёмную тему"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  )
}

export function AccountPanel({
  initialStep,
  initialMessage,
}: {
  initialStep: AccountStep
  initialMessage?: string
}) {
  const [step, setStep] = useState(initialStep)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [repeat, setRepeat] = useState("")
  const [resetToken, setResetToken] = useState<string | null>()
  const [resetRequested, setResetRequested] = useState(false)
  const [errors, setErrors] = useState<AccountErrors>({})
  const [message, setMessage] = useState(initialMessage)
  const [busy, setBusy] = useState(false)
  const [verifyRequired, setVerifyRequired] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const focusField = useRef<AccountField | undefined>(undefined)
  const messageRef = useRef<HTMLParagraphElement>(null)
  const pending = useRef(false)
  const stepHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (focusField.current) {
      formRef.current
        ?.querySelector<HTMLElement>(`#account-${focusField.current}`)
        ?.focus()
      focusField.current = undefined
    } else if (message) messageRef.current?.focus()
  }, [errors, message])

  useEffect(() => {
    if (initialStep !== "reset-password") return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      const url = new URL(window.location.href)
      const token = new URLSearchParams(url.hash.slice(1)).get("token")
      window.history.replaceState(null, "", "/?account=reset")
      setResetToken(token && /^[A-Za-z0-9]{24}$/.test(token) ? token : null)
    })
    return () => {
      active = false
    }
  }, [initialStep])

  function showErrors(next: AccountErrors) {
    focusField.current = (
      ["name", "email", "password", "repeat"] as const
    ).find((field) => next[field])
    setErrors(next)
  }

  function changeStep(next: AccountStep, keepEmail = false) {
    setName("")
    if (!keepEmail) setEmail("")
    setPassword("")
    setRepeat("")
    setResetToken(null)
    setResetRequested(false)
    setErrors({})
    setMessage(undefined)
    setVerifyRequired(false)
    setStep(next)
    requestAnimationFrame(() => stepHeading.current?.focus())
    if (next === "sign-in" && window.location.search) {
      window.history.replaceState(null, "", "/")
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const address = email.trim()
    const displayName = normalizeDisplayName(name)
    const nextErrors: AccountErrors = {}
    if (step === "sign-up" && !displayName) {
      nextErrors.name = `Введите имя длиной до ${displayNameLimit} символов`
    }
    if (
      !resetForm &&
      (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254)
    ) {
      nextErrors.email = "Введите адрес в формате name@example.com"
    }
    if (withPassword && !password) nextErrors.password = "Введите пароль"
    if (
      (step === "sign-up" || resetForm) &&
      password &&
      (password.length < 12 || password.length > 128)
    ) {
      nextErrors.password = passwordLengthHint
    }
    if (resetForm && repeat !== password) {
      nextErrors.repeat = "Пароли не совпадают. Повторите новый пароль"
    }
    showErrors(nextErrors)
    setMessage(undefined)
    if (Object.keys(nextErrors).length) return

    const path = resetForm
      ? "reset-password"
      : step === "request-reset"
        ? "request-password-reset"
        : withPassword
          ? `${step}/email`
          : "send-verification-email"
    pending.current = true
    setBusy(true)
    try {
      const result = await fetch(`/api/auth/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          resetForm
            ? { token: resetToken, newPassword: password }
            : withPassword
              ? {
                  email: address,
                  password,
                  ...(step === "sign-up" ? { name: displayName } : {}),
                }
              : { email: address }
        ),
        cache: "no-store",
      })
      if (result.ok) {
        if (step === "sign-in") {
          notifySessionChange()
          window.location.replace("/")
        } else if (resetForm) {
          notifySessionChange()
          changeStep("reset-done")
        } else if (step === "request-reset") {
          setResetRequested(true)
        } else changeStep("verify", true)
        return
      }
      const data: { code?: string } = await result.json()
      if (data.code === "VERIFY_REQUIRED") {
        setVerifyRequired(true)
        setMessage("Подтвердите почту по ссылке из письма, чтобы войти")
      } else if (data.code === "RATE_LIMITED") {
        setMessage("Слишком много запросов. Попробуйте ещё раз позже")
      } else if (step === "sign-in" && data.code === "INVALID_CREDENTIALS") {
        setVerifyRequired(false)
        setMessage("Не удалось войти. Проверьте почту и пароль")
      } else if (resetForm && data.code === "INVALID_TOKEN") {
        changeStep("reset-invalid")
      } else if (resetForm && data.code === "INVALID_PASSWORD_LENGTH") {
        showErrors({ password: passwordLengthHint })
      } else {
        showRequestError()
      }
    } catch {
      showRequestError()
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function showRequestError() {
    if (step === "sign-in") {
      setMessage(
        "Не удалось подключиться. Проверьте соединение и попробуйте войти снова"
      )
    } else if (step === "sign-up") {
      setMessage("Не удалось создать аккаунт. Попробуйте ещё раз")
    } else if (resetForm) {
      setMessage("Не удалось сохранить новый пароль. Попробуйте ещё раз")
    } else {
      setMessage(
        "Не удалось отправить запрос. Проверьте подключение и попробуйте ещё раз"
      )
    }
  }

  const emailStep = step === "verify" || step === "resend"
  const resetForm = step === "reset-password"
  const withPassword = step === "sign-in" || step === "sign-up" || resetForm
  const invalidReset =
    step === "reset-invalid" || (resetForm && resetToken === null)
  const action = actions[step] ?? "Отправить письмо повторно"

  return (
    <main className="phase-two-controls relative grid min-h-dvh place-items-center px-4 py-16">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <Card className="w-full max-w-md min-w-0 text-base [--card-spacing:1.5rem]">
        <CardHeader>
          <h1
            ref={stepHeading}
            tabIndex={-1}
            className="text-[1.75rem]/9 font-semibold"
          >
            {invalidReset ? titles["reset-invalid"] : titles[step]}
          </h1>
        </CardHeader>
        <CardContent className="grid gap-4">
          {invalidReset ? (
            <>
              <p>
                Не удалось обновить пароль по этой ссылке. Запросите новую
                ссылку для сброса
              </p>
              <Button onClick={() => changeStep("request-reset")}>
                Запросить новую ссылку
              </Button>
            </>
          ) : resetForm && resetToken === undefined ? (
            <p role="status">Загружаем данные…</p>
          ) : step === "verified" || step === "reset-done" ? (
            <>
              <p>
                {step === "verified"
                  ? "Войдите с почтой и паролем"
                  : "Пароль обновлён. Войдите с новым паролем"}
              </p>
              <Button onClick={() => changeStep("sign-in")}>
                Перейти ко входу
              </Button>
            </>
          ) : (
            <>
              {emailStep && (
                <p role="status" className="text-muted-foreground">
                  {step === "resend"
                    ? "Не удалось подтвердить почту по этой ссылке. Запросите новое письмо или войдите, если вы уже подтвердили адрес"
                    : "Если на этот адрес можно отправить письмо для подтверждения, оно скоро придёт. Откройте ссылку в письме"}
                </p>
              )}
              {resetRequested && (
                <p role="status" className="text-muted-foreground">
                  Если аккаунт с таким адресом существует, мы отправим письмо со
                  ссылкой для сброса пароля
                </p>
              )}
              <form
                ref={formRef}
                noValidate
                onSubmit={submit}
                className="grid gap-4"
              >
                {message && (
                  <p
                    role="alert"
                    tabIndex={-1}
                    ref={messageRef}
                    className="text-destructive"
                  >
                    {message}
                  </p>
                )}
                {(errors.name ||
                  errors.email ||
                  errors.password ||
                  errors.repeat) && (
                  <p role="alert" className="text-destructive">
                    Проверьте поля с ошибками
                  </p>
                )}
                {step === "sign-up" && (
                  <Field className="gap-2">
                    <FieldLabel htmlFor="account-name">
                      Имя пользователя
                    </FieldLabel>
                    <Input
                      id="account-name"
                      autoComplete="nickname"
                      required
                      maxLength={displayNameLimit}
                      disabled={busy}
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value)
                        if (errors.name)
                          setErrors({ ...errors, name: undefined })
                      }}
                      aria-invalid={Boolean(errors.name)}
                      aria-describedby={
                        errors.name ? "account-name-error" : undefined
                      }
                    />
                    {errors.name && (
                      <FieldError id="account-name-error">
                        {errors.name}
                      </FieldError>
                    )}
                  </Field>
                )}
                {!resetForm && (
                  <Field className="gap-2">
                    <FieldLabel htmlFor="account-email">
                      Электронная почта
                    </FieldLabel>
                    <Input
                      id="account-email"
                      type="email"
                      autoComplete="email"
                      required
                      disabled={busy}
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value)
                        setResetRequested(false)
                        if (errors.email)
                          setErrors({ ...errors, email: undefined })
                      }}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={
                        errors.email ? "account-email-error" : undefined
                      }
                    />
                    {errors.email && (
                      <FieldError id="account-email-error">
                        {errors.email}
                      </FieldError>
                    )}
                  </Field>
                )}
                {withPassword &&
                  (resetForm
                    ? (["password", "repeat"] as const)
                    : (["password"] as const)
                  ).map((field) => (
                    <Field className="gap-2" key={`${step}-${field}`}>
                      <FieldLabel htmlFor={`account-${field}`}>
                        {field === "repeat"
                          ? "Повторите пароль"
                          : resetForm
                            ? "Новый пароль"
                            : "Пароль"}
                      </FieldLabel>
                      <PasswordInput
                        id={`account-${field}`}
                        visibilityLabel={
                          field === "repeat" ? "подтверждение пароля" : "пароль"
                        }
                        autoComplete={
                          step === "sign-in"
                            ? "current-password"
                            : "new-password"
                        }
                        required
                        disabled={busy}
                        value={field === "repeat" ? repeat : password}
                        onChange={(event) => {
                          if (field === "repeat") setRepeat(event.target.value)
                          else setPassword(event.target.value)
                          if (errors[field])
                            setErrors({ ...errors, [field]: undefined })
                        }}
                        aria-invalid={Boolean(errors[field])}
                        aria-describedby={
                          errors[field] ? `account-${field}-error` : undefined
                        }
                      />
                      {errors[field] && (
                        <FieldError id={`account-${field}-error`}>
                          {errors[field]}
                        </FieldError>
                      )}
                    </Field>
                  ))}
                <Button type="submit" disabled={busy}>
                  {busy ? "Отправляем…" : action}
                </Button>
              </form>
              {verifyRequired && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => changeStep("verify", true)}
                >
                  Отправить письмо повторно
                </Button>
              )}
              <Button
                variant="link"
                disabled={busy}
                onClick={() =>
                  changeStep(step === "sign-in" ? "sign-up" : "sign-in")
                }
              >
                {step === "sign-in"
                  ? "Создать аккаунт"
                  : step === "resend"
                    ? "Перейти ко входу"
                    : "Вернуться ко входу"}
              </Button>
              {step === "sign-in" && (
                <Button
                  variant="link"
                  disabled={busy}
                  onClick={() => changeStep("request-reset", true)}
                >
                  Восстановить пароль
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
