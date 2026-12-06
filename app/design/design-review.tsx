"use client"

import { useState, type ReactNode } from "react"
import {
  CalendarIcon,
  CircleUserIcon,
  EyeIcon,
  HeartIcon,
  InboxIcon,
  Loader2Icon,
  LockIcon,
  Pencil,
  PlusIcon,
  UsersIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { useSyncExternalStore } from "react"
import { cn } from "cn"

import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
  FieldContent,
} from "@/components/ui/field"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

import { DesignReviewOverlays } from "./design-review-overlays"
import { DesignReviewCalendar } from "./design-review-calendar"
import { DesignReviewSidebar } from "./design-review-sidebar"

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">{children}</CardContent>
    </Card>
  )
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>
}

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )
  const themes = [
    { value: "system", label: "Система" },
    { value: "light", label: "Светлая" },
    { value: "dark", label: "Тёмная" },
  ] as const

  return (
    <div className="flex items-center gap-1 rounded-[var(--radius-pill)] bg-surface-muted p-1">
      {themes.map(({ value, label }) => (
        <Button
          key={value}
          size="sm"
          variant={ready && theme === value ? "default" : "ghost"}
          onClick={() => setTheme(value)}
        >
          {label}
        </Button>
      ))}
    </div>
  )
}

function PrimitivesSection() {
  return (
    <Section
      title="Кнопки"
      description="Button: все варианты и размеры, состояния с иконками и disabled."
    >
      <Row>
        <Button>Основная</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="secondary">Вторичная</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Опасная</Button>
        <Button variant="link">Ссылка</Button>
      </Row>
      <Row>
        <Button size="xs">XS</Button>
        <Button size="sm">SM</Button>
        <Button size="default">Default</Button>
        <Button size="lg">LG</Button>
      </Row>
      <Row>
        <Button>
          <PlusIcon data-icon="inline-start" /> Создать
        </Button>
        <Button variant="outline">
          Дата <CalendarIcon data-icon="inline-end" />
        </Button>
        <Button disabled>Недоступна</Button>
        <Button disabled>
          <Loader2Icon data-icon="inline-start" /> Сохраняем…
        </Button>
      </Row>
      <Row>
        <Button size="icon-xs" variant="outline" aria-label="Иконка XS">
          <PlusIcon />
        </Button>
        <Button size="icon-sm" variant="outline" aria-label="Иконка SM">
          <PlusIcon />
        </Button>
        <Button size="icon" variant="outline" aria-label="Иконка Default">
          <PlusIcon />
        </Button>
        <Button size="icon-lg" variant="outline" aria-label="Иконка LG">
          <PlusIcon />
        </Button>
      </Row>
    </Section>
  )
}

function BadgesSection() {
  return (
    <Section title="Бейджи" description="Badge: все варианты.">
      <Row>
        <Badge>Default</Badge>
        <Badge variant="secondary">Secondary</Badge>
        <Badge variant="destructive">Destructive</Badge>
        <Badge variant="outline">Outline</Badge>
        <Badge variant="ghost">Ghost</Badge>
        <Badge variant="link">Link</Badge>
      </Row>
    </Section>
  )
}

function CardsSection() {
  return (
    <Section
      title="Карточки"
      description="Card: обычная, компактная, с действием в шапке и кликабельная (interactive)."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Card size="sm">
          <CardHeader>
            <CardTitle>Компактная</CardTitle>
            <CardDescription>
              size=&quot;sm&quot; — уменьшенные отступы
            </CardDescription>
          </CardHeader>
          <CardContent>Текст внутри карточки.</CardContent>
        </Card>
        <Card interactive>
          <CardHeader>
            <CardTitle>Кликабельная</CardTitle>
            <CardDescription>
              Наведи и нажми — видно hover и pressed
            </CardDescription>
          </CardHeader>
          <CardFooter className="justify-between text-muted-foreground">
            <span>Подъём на 2px</span>
            <HeartIcon className="size-4" />
          </CardFooter>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Карточка с действием</CardTitle>
          <CardDescription>
            CardAction в правом верхнем углу шапки
          </CardDescription>
          <CardAction>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Редактировать заметку"
            >
              <Pencil aria-hidden="true" />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          Контент карточки. Футер отделяется верхней границей.
        </CardContent>
        <CardFooter className="justify-end border-t">
          <Button size="sm" variant="ghost">
            Отмена
          </Button>
          <Button size="sm">Сохранить</Button>
        </CardFooter>
      </Card>
    </Section>
  )
}

function FormSection() {
  return (
    <>
      <Section
        title="Поля ввода"
        description="Input, Textarea, Label, Select: примеры полей и их состояний."
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="review-email">Почта</Label>
            <Input
              id="review-email"
              type="email"
              placeholder="name@example.com"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="review-disabled">Недоступное поле</Label>
            <Input
              id="review-disabled"
              disabled
              defaultValue="Нельзя изменить"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="review-invalid">Поле с ошибкой</Label>
            <Input id="review-invalid" aria-invalid defaultValue="не-почта" />
            <p className="text-sm text-destructive">
              Введите адрес почты полностью.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="review-time">Время (ЧЧ:ММ)</Label>
            <Input id="review-time" type="time" defaultValue="10:30" />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="review-textarea">Описание</Label>
            <Textarea
              id="review-textarea"
              placeholder="Растёт по содержимому (field-sizing: content)"
            />
            <Textarea
              id="review-textarea-invalid"
              aria-invalid
              placeholder="Textarea с ошибкой"
            />
            <Textarea
              id="review-textarea-disabled"
              disabled
              placeholder="Textarea недоступна"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="review-category">Категория</Label>
            <Select items={categoryItems} defaultValue="gift">
              <SelectTrigger id="review-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categoryItems.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Section>
      <Section
        title="Field"
        description="Field, FieldSet, FieldLegend, FieldGroup, FieldContent, FieldTitle, FieldDescription, FieldError, FieldSeparator."
      >
        <FieldSet>
          <FieldLegend>Данные события</FieldLegend>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="review-field-title">Название</FieldLabel>
              <FieldDescription>
                Показывается в календаре и на карточке.
              </FieldDescription>
              <Input id="review-field-title" defaultValue="Поход в кино" />
              <FieldError>Название не может быть пустым.</FieldError>
            </Field>
            <Field orientation="horizontal">
              <FieldLabel htmlFor="review-field-time">Начало</FieldLabel>
              <Input id="review-field-time" type="time" defaultValue="19:00" />
            </Field>
            <FieldSeparator>или</FieldSeparator>
            <Field orientation="responsive">
              <FieldContent>
                <FieldTitle>Весь день</FieldTitle>
                <FieldDescription>
                  Событие без времени начала и конца.
                </FieldDescription>
              </FieldContent>
              <Switch defaultChecked aria-label="Весь день" />
            </Field>
          </FieldGroup>
        </FieldSet>
      </Section>
      <Section
        title="Select"
        description="Select: группы, подписи, разделитель, недоступный элемент."
      >
        <Select items={selectItems} defaultValue="food">
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Темы заметок</SelectLabel>
              <SelectItem value="gift">Подарки</SelectItem>
              <SelectItem value="food">Еда</SelectItem>
              <SelectItem value="hobby">Хобби</SelectItem>
              <SelectItem value="films">Фильмы и сериалы</SelectItem>
              <SelectItem value="archived" disabled>
                Архив
              </SelectItem>
            </SelectGroup>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Служебные</SelectLabel>
              <SelectItem value="other">Другое</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <Row>
          <Select items={selectItems} defaultValue="gift">
            <SelectTrigger size="sm" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="gift">Подарки</SelectItem>
              <SelectItem value="food">Еда</SelectItem>
            </SelectContent>
          </Select>
          <Select items={selectItems} disabled defaultValue="gift">
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="gift">Подарки</SelectItem>
            </SelectContent>
          </Select>
        </Row>
      </Section>
      <Section
        title="Combobox"
        description="Combobox: выбор с поиском по списку. Отличается от Select полем ввода для фильтрации — подходит для длинных списков."
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="review-combobox">Тема заметки</Label>
            <Combobox items={comboboxItems}>
              <ComboboxInput
                id="review-combobox"
                placeholder="Начните вводить…"
              />
              <ComboboxContent>
                <ComboboxEmpty>Ничего не найдено.</ComboboxEmpty>
                <ComboboxList>
                  {(item: string) => (
                    <ComboboxItem key={item} value={item}>
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="review-combobox-disabled">Недоступный</Label>
            <Combobox items={comboboxItems}>
              <ComboboxInput
                id="review-combobox-disabled"
                placeholder="Начните вводить…"
                disabled
              />
              <ComboboxContent>
                <ComboboxEmpty>Ничего не найдено.</ComboboxEmpty>
                <ComboboxList>
                  {(item: string) => (
                    <ComboboxItem key={item} value={item}>
                      {item}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
        </div>
      </Section>
      <Section
        title="InputGroup"
        description="InputGroup: поле с аддонами — иконка, текст и кнопка внутри контейнера поля."
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <InputGroup className="max-w-xs">
            <InputGroupAddon align="inline-start">
              <CalendarIcon aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput placeholder="Дата события" />
          </InputGroup>
          <InputGroup className="max-w-xs">
            <InputGroupInput placeholder="Заметка партнёру" />
            <InputGroupAddon align="inline-end">
              <InputGroupText>0/140</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        </div>
      </Section>
      <Section
        title="RadioGroup и Switch"
        description="Выбор одного значения и переключатели."
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <RadioGroup defaultValue="shared" aria-label="Пространство записи">
            {[
              { value: "personal", label: "Личная" },
              { value: "shared", label: "Общая" },
            ].map(({ value, label }) => (
              <label
                key={value}
                className="flex min-h-9 cursor-pointer items-center gap-3 rounded-xl px-3 hover:bg-muted"
              >
                <RadioGroupItem value={value} />
                {label}
              </label>
            ))}
          </RadioGroup>
          <div className="flex flex-col gap-4">
            <label className="flex items-center gap-3">
              <Switch defaultChecked aria-label="Секретная заметка" />
              <span className="text-sm">Секретная заметка</span>
            </label>
            <label className="flex items-center gap-3">
              <Switch aria-label="Уведомления" />
              <span className="text-sm">Уведомления</span>
            </label>
            <label className="flex items-center gap-3">
              <Switch disabled aria-label="Недоступный переключатель" />
              <span className="text-sm text-muted-foreground">Недоступный</span>
            </label>
            <label className="flex items-center gap-3">
              <Switch
                size="sm"
                defaultChecked
                aria-label="Маленький переключатель"
              />
              <span className="text-sm">Маленький (sm)</span>
            </label>
          </div>
        </div>
      </Section>
    </>
  )
}

const categoryItems = [
  { value: "gift", label: "Подарки" },
  { value: "food", label: "Еда" },
  { value: "hobby", label: "Хобби" },
]

// Строковые элементы для Combobox: официальный сценарий из примеров Base UI Combobox.
const comboboxItems = categoryItems.map(({ label }) => label)

const selectItems = [
  ...categoryItems,
  { value: "films", label: "Фильмы и сериалы" },
  { value: "other", label: "Другое" },
]

function TabsSection() {
  return (
    <Section
      title="Табы"
      description="Tabs: вариант по умолчанию и line, вертикальная ориентация."
    >
      <Tabs defaultValue="my">
        <TabsList>
          <TabsTrigger value="my">Моё</TabsTrigger>
          <TabsTrigger value="shared">Общее</TabsTrigger>
          <TabsTrigger value="archive" disabled>
            Архив
          </TabsTrigger>
        </TabsList>
        <TabsContent value="my">Содержимое «Моё».</TabsContent>
        <TabsContent value="shared">Содержимое «Общее».</TabsContent>
      </Tabs>
      <Tabs defaultValue="notes">
        <TabsList variant="line">
          <TabsTrigger value="notes">Заметки</TabsTrigger>
          <TabsTrigger value="events">События</TabsTrigger>
        </TabsList>
        <TabsContent value="notes">Содержимое «Заметки».</TabsContent>
        <TabsContent value="events">Содержимое «События».</TabsContent>
      </Tabs>
      <Tabs defaultValue="first" orientation="vertical">
        <TabsList>
          <TabsTrigger value="first">Первый</TabsTrigger>
          <TabsTrigger value="second">Второй</TabsTrigger>
        </TabsList>
        <TabsContent value="first">Вертикальные табы.</TabsContent>
        <TabsContent value="second">Второй пункт.</TabsContent>
      </Tabs>
    </Section>
  )
}

function AvatarSection() {
  return (
    <Section
      title="Аватары"
      description="Avatar: размеры, изображение, заглушка, бейдж и группа."
    >
      <Row>
        <Avatar size="sm">
          <AvatarFallback>МК</AvatarFallback>
        </Avatar>
        <Avatar>
          <AvatarFallback>МК</AvatarFallback>
        </Avatar>
        <Avatar size="lg">
          <AvatarFallback>МК</AvatarFallback>
        </Avatar>
        <Avatar size="lg">
          <AvatarImage src={avatarImageDataUri} alt="Аватар" />
          <AvatarFallback>МК</AvatarFallback>
        </Avatar>
        <Avatar>
          <AvatarFallback>МК</AvatarFallback>
          <AvatarBadge aria-label="Онлайн" />
        </Avatar>
      </Row>
      <Row>
        <AvatarGroup>
          <Avatar>
            <AvatarFallback>МК</AvatarFallback>
          </Avatar>
          <Avatar>
            <AvatarFallback>АП</AvatarFallback>
          </Avatar>
          <AvatarGroupCount>+5</AvatarGroupCount>
        </AvatarGroup>
      </Row>
    </Section>
  )
}

// Инлайновый SVG вместо сетевой картинки: страница не должна делать запросов.
const avatarImageDataUri =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#c9b8e8"/><circle cx="32" cy="24" r="12" fill="#5b4a7e"/><path d="M8 64c2-16 12-22 24-22s22 6 24 22z" fill="#5b4a7e"/></svg>'
  )

function FeedbackSection() {
  const [updatePending, setUpdatePending] = useState(false)

  return (
    <>
      <Section title="Skeleton" description="Заглушки загрузки.">
        <div className="flex w-full max-w-sm flex-col gap-3">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-xl" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
          <Skeleton className="h-24 w-full" />
        </div>
      </Section>
      <Section
        title="Progress"
        description="Progress: детерминированное и неопределённое состояние, с подписью и значением."
      >
        <div className="flex w-full max-w-sm flex-col gap-4">
          <Progress value={25}>
            <ProgressLabel>Загрузка</ProgressLabel>
            <ProgressValue />
          </Progress>
          <Progress value={70} />
          {/* value={null} — неопределённое состояние (индикатор «ползёт» без процента) */}
          <Progress value={null} />
        </div>
      </Section>
      <Section
        title="Empty"
        description="Состояние «Сервер недоступен» по контракту дизайн-системы: заголовок, пояснение и кнопка обновления."
      >
        <Empty className="rounded-[var(--radius-card)] bg-surface-muted">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon />
            </EmptyMedia>
            <EmptyTitle>Сервер недоступен</EmptyTitle>
            <EmptyDescription>
              Проверьте соединение и попробуйте обновить. Данные появятся после
              успешного ответа.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              disabled={updatePending}
              onClick={() => {
                setUpdatePending(true)
                window.setTimeout(() => setUpdatePending(false), 2000)
              }}
            >
              {updatePending ? (
                <>
                  <Loader2Icon data-icon="inline-start" /> Обновляем…
                </>
              ) : (
                "Обновить"
              )}
            </Button>
          </EmptyContent>
        </Empty>
      </Section>
      <Section
        title="Метки типа и темы заметки"
        description="Метки доступа по контракту дизайн-системы и пять заливок темы заметки."
      >
        <Row>
          <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-surface-card px-2 py-0.5 text-xs font-medium text-text-primary ring-1 ring-foreground/5">
            <CircleUserIcon className="size-3" /> Личная
          </span>
          <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-action-primary px-2 py-0.5 text-xs font-medium text-text-on-primary">
            <UsersIcon className="size-3" /> Общая
          </span>
          <span className="text-text-on-accent inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-surface-accent px-2 py-0.5 text-xs font-medium">
            <EyeIcon className="size-3" /> Доступна партнёру
          </span>
          <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] bg-text-primary px-2 py-0.5 text-xs font-medium text-surface-app">
            <LockIcon className="size-3" /> Секретная
          </span>
        </Row>
        <Row>
          {[
            { token: "--lavender", className: "bg-lavender", label: "Лаванда" },
            { token: "--apricot", className: "bg-apricot", label: "Абрикос" },
            { token: "--rose", className: "bg-rose", label: "Роза" },
            { token: "--sage", className: "bg-sage", label: "Шалфей" },
            { token: "--sky", className: "bg-sky", label: "Небо" },
          ].map(({ token, className, label }) => (
            <span
              key={token}
              className={cn(
                "inline-flex items-center gap-2 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium text-text-primary ring-1 ring-foreground/5",
                className
              )}
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-text-secondary"
              />
              {label}
            </span>
          ))}
        </Row>
      </Section>
      <Section
        title="Separator"
        description="Горизонтальный и вертикальный разделитель."
      >
        <div className="flex w-full flex-col gap-4">
          <span className="text-sm">Выше разделителя</span>
          <Separator />
          <span className="text-sm">Ниже разделителя</span>
        </div>
        <div className="flex h-16 items-center gap-4">
          <span className="text-sm">Слева</span>
          <Separator orientation="vertical" />
          <span className="text-sm">Справа</span>
        </div>
      </Section>
    </>
  )
}

export function DesignReview() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8 [&_[data-slot=skeleton]]:animate-none">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">Design Review</h1>
            <p className="text-sm text-muted-foreground">
              Все компоненты дизайн-системы. Переключите тему, чтобы проверить
              обе палитры.
            </p>
          </div>
          <ThemeSwitcher />
        </div>
        <Separator />
      </header>

      <PrimitivesSection />
      <BadgesSection />
      <CardsSection />
      <FormSection />
      <TabsSection />
      <AvatarSection />
      <FeedbackSection />
      <DesignReviewCalendar />
      <DesignReviewOverlays />
      <DesignReviewSidebar />

      <footer className="pb-8 text-center text-xs text-muted-foreground">
        Страница только для design review: без авторизации и запросов к бэкенду.
      </footer>
    </div>
  )
}
