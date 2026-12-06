"use client"

import { useState, type ReactNode } from "react"
import { CalendarIcon, SearchIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxCollection,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress"

import { ThemeSwitcher } from "./design-review"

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

const noteTopics = [
  "Подарки",
  "Еда",
  "Хобби",
  "Фильмы и сериалы",
  "Путешествия",
  "Спорт",
  "Книги",
  "Другое",
]

const timezones = [
  {
    value: "Америка",
    items: ["(GMT-5) Нью-Йорк", "(GMT-8) Лос-Анджелес", "(GMT-3) Сан-Паулу"],
  },
  {
    value: "Европа",
    items: ["(GMT+0) Лондон", "(GMT+1) Париж", "(GMT+3) Москва"],
  },
  {
    value: "Азия и Океания",
    items: ["(GMT+9) Токио", "(GMT+8) Шанхай", "(GMT+11) Сидней"],
  },
] as const

function ComboboxSection() {
  const anchor = useComboboxAnchor()
  const [chips, setChips] = useState<string[]>([noteTopics[0]])

  return (
    <Section
      title="Combobox"
      description="Выбор с поиском: одиночный, с группами, множественный с чипами, недоступный."
    >
      <Row>
        <div className="flex w-full max-w-xs flex-col gap-2">
          <Combobox items={noteTopics}>
            <ComboboxInput placeholder="Одиночный: начните вводить…" />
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
        <div className="flex w-full max-w-xs flex-col gap-2">
          <Combobox items={noteTopics} disabled>
            <ComboboxInput placeholder="Недоступный" disabled />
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
      </Row>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Combobox items={timezones}>
          <ComboboxInput placeholder="С группами: выберите город…" />
          <ComboboxContent>
            <ComboboxEmpty>Ничего не найдено.</ComboboxEmpty>
            <ComboboxList>
              {(group: (typeof timezones)[number]) => (
                <ComboboxGroup key={group.value} items={group.items}>
                  <ComboboxLabel>{group.value}</ComboboxLabel>
                  <ComboboxCollection>
                    {(item: string) => (
                      <ComboboxItem key={item} value={item}>
                        {item}
                      </ComboboxItem>
                    )}
                  </ComboboxCollection>
                </ComboboxGroup>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Combobox
          multiple
          autoHighlight
          items={noteTopics}
          value={chips}
          onValueChange={setChips}
        >
          <ComboboxChips ref={anchor}>
            <ComboboxValue>
              {(values: string[]) => (
                <>
                  {values.map((value) => (
                    <ComboboxChip key={value}>{value}</ComboboxChip>
                  ))}
                  <ComboboxChipsInput placeholder="Несколько тем…" />
                </>
              )}
            </ComboboxValue>
          </ComboboxChips>
          <ComboboxContent anchor={anchor}>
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
        <p className="text-sm text-muted-foreground">
          Выбрано: {chips.length ? chips.join(", ") : "ничего"}
        </p>
      </div>
    </Section>
  )
}

function InputGroupSection() {
  return (
    <Section
      title="InputGroup"
      description="Поле с аддонами: иконки, текст, кнопки внутри контейнера поля."
    >
      <div className="grid w-full max-w-md gap-4">
        <InputGroup>
          <InputGroupAddon align="inline-start">
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput placeholder="Поиск по заметкам…" />
          <InputGroupAddon align="inline-end">
            <InputGroupText>Ctrl+K</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <InputGroup>
          <InputGroupAddon align="inline-start">
            <CalendarIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput placeholder="Дата события" />
          <InputGroupAddon align="inline-end">
            <InputGroupButton variant="outline" size="xs">
              Сегодня
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <InputGroup>
          <InputGroupInput placeholder="Заметка партнёру" aria-invalid />
          <InputGroupAddon align="inline-end">
            <InputGroupText>0/140</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <InputGroup data-disabled="true">
          <InputGroupInput placeholder="Недоступное поле" disabled />
        </InputGroup>
      </div>
    </Section>
  )
}

function ProgressSection() {
  const [value, setValue] = useState(35)

  return (
    <Section
      title="Progress"
      description="Индикатор выполнения: детерминированный (управляется кнопками), с подписью и неопределённый."
    >
      <div className="flex w-full max-w-sm flex-col gap-4">
        <Progress value={value}>
          <ProgressLabel>Синхронизация</ProgressLabel>
          <ProgressValue />
        </Progress>
        <Row>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setValue((current) => Math.max(0, current - 10))}
          >
            −10
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setValue((current) => Math.min(100, current + 10))}
          >
            +10
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setValue(0)}>
            Сбросить
          </Button>
        </Row>
        {/* value={null} — неопределённое состояние: индикатор «ползёт» без процента */}
        <Progress value={null} aria-label="Неопределённая загрузка" />
      </div>
    </Section>
  )
}

export function DesignReviewNew() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium">
              Design Review — новые компоненты
            </h1>
            <p className="text-sm text-muted-foreground">
              Combobox, InputGroup и Progress. Переключите тему, чтобы проверить
              обе палитры.
            </p>
          </div>
          <ThemeSwitcher />
        </div>
      </header>

      <ComboboxSection />
      <InputGroupSection />
      <ProgressSection />

      <footer className="pb-8 text-center text-xs text-muted-foreground">
        Страница только для design review: без авторизации и запросов к бэкенду.
      </footer>
    </div>
  )
}
