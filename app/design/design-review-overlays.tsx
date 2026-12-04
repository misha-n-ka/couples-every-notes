"use client"

import { useState } from "react"
import {
  ChevronDownIcon,
  CreditCardIcon,
  LogOutIcon,
  SettingsIcon,
  SparklesIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UserIcon,
} from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { toast, Toaster } from "@/components/ui/toast"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

function DialogSection() {
  return (
    <div className="flex flex-wrap gap-3">
      <Dialog>
        <DialogTrigger render={<Button>Открыть диалог</Button>} />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Редактирование заметки</DialogTitle>
            <DialogDescription>
              Диалог по центру с затемнением фона. Клик по фону закрывает диалог и сохраняет черновик.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="review-dialog-title">Название</FieldLabel>
            <Input id="review-dialog-title" defaultValue="Поход в кино" />
            <FieldError>Пример сообщения об ошибке внутри диалога.</FieldError>
          </Field>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Отмена</DialogClose>
            <DialogClose render={<Button />}>Сохранить</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog>
        <DialogTrigger render={<Button variant="outline">Без крестика</Button>} />
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Диалог без кнопки закрытия</DialogTitle>
            <DialogDescription>Закрыть можно действиями в футере.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Понятно</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AlertDialogSection() {
  return (
    <div className="flex flex-wrap gap-3">
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="destructive">Удалить заметку</Button>} />
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <TriangleAlertIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>Удалить заметку?</AlertDialogTitle>
            <AlertDialogDescription>
              Заметка «Список подарков» будет удалена безвозвратно. Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction variant="destructive">Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="outline">Компактный размер</Button>} />
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Предупреждение</AlertDialogTitle>
            <AlertDialogDescription>
              size=&quot;sm&quot;: две равные кнопки в футере.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Позже</AlertDialogCancel>
            <AlertDialogAction>Продолжить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

const sheetSides = [
  { side: "right", label: "Справа" },
  { side: "left", label: "Слева" },
  { side: "top", label: "Сверху" },
  { side: "bottom", label: "Снизу" },
] as const

function SheetSection() {
  return (
    <div className="flex flex-wrap gap-3">
      {sheetSides.map(({ side, label }) => (
        <Sheet key={side}>
          <SheetTrigger render={<Button variant="outline">Sheet {label}</Button>} />
          <SheetContent side={side}>
            <SheetHeader>
              <SheetTitle>Sheet: {label}</SheetTitle>
              <SheetDescription>Выезжающая панель со стороны «{side}».</SheetDescription>
            </SheetHeader>
            <div className="flex-1 p-6 text-sm">Содержимое панели.</div>
          </SheetContent>
        </Sheet>
      ))}
    </div>
  )
}

function DrawerSection() {
  return (
    <div className="flex flex-wrap gap-3">
      <Drawer showSwipeHandle>
        <DrawerTrigger render={<Button>Открыть Drawer снизу</Button>} />
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Создание события</DrawerTitle>
            <DrawerDescription>
              Bottom sheet: на телефоне так открываются формы. Потяните вниз, чтобы закрыть.
            </DrawerDescription>
          </DrawerHeader>
          <div className="p-4 text-sm">Содержимое шторки.</div>
          <DrawerFooter>
            <DrawerClose render={<Button variant="outline" />}>Закрыть</DrawerClose>
            <DrawerClose render={<Button />}>Готово</DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
      <Drawer swipeDirection="right">
        <DrawerTrigger render={<Button variant="outline">Drawer справа</Button>} />
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Боковая шторка</DrawerTitle>
            <DrawerDescription>Открывается справа, закрывается свайпом.</DrawerDescription>
          </DrawerHeader>
          <div className="p-4 text-sm">Содержимое шторки.</div>
        </DrawerContent>
      </Drawer>
    </div>
  )
}

function DropdownMenuSection() {
  const [showEmails, setShowEmails] = useState(true)
  const [space, setSpace] = useState("shared")

  return (
    <div className="flex flex-wrap gap-3">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline">Меню аккаунта</Button>} />
        <DropdownMenuContent>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Аккаунт</DropdownMenuLabel>
            <DropdownMenuItem>
              <UserIcon />
              Профиль
              <DropdownMenuShortcut>⇧P</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem>
              <SettingsIcon />
              Настройки
              <DropdownMenuShortcut>⌘,</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem disabled>
              <CreditCardIcon />
              Подписка
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked={showEmails} onCheckedChange={setShowEmails}>
            Письма о событиях
          </DropdownMenuCheckboxItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <SparklesIcon />
              Пространство
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={space} onValueChange={setSpace}>
                <DropdownMenuRadioItem value="personal">Личное</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="shared">Общее</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">
            <LogOutIcon />
            Выйти
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" aria-label="Меню заметки">
              Меню заметки <ChevronDownIcon />
            </Button>
          }
        />
        <DropdownMenuContent align="start">
          <DropdownMenuItem>Открыть</DropdownMenuItem>
          <DropdownMenuItem>Редактировать</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">
            <Trash2Icon />
            Удалить
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function PopoverTooltipSection() {
  return (
    <div className="flex flex-wrap gap-3">
      <Popover>
        <PopoverTrigger render={<Button variant="outline">Popover</Button>} />
        <PopoverContent>
          <PopoverHeader>
            <PopoverTitle>Выбор даты</PopoverTitle>
            <PopoverDescription>
              В продукте внутри Popover открывается календарь расписания.
            </PopoverDescription>
          </PopoverHeader>
          <Button size="sm">Готово</Button>
        </PopoverContent>
      </Popover>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline">Наведи на меня</Button>} />
        <TooltipContent>Подсказка сверху</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<Button variant="ghost" aria-label="Иконка с подсказкой" />} >
          <SparklesIcon />
        </TooltipTrigger>
        <TooltipContent side="bottom">Подсказка у иконки без подписи</TooltipContent>
      </Tooltip>
    </div>
  )
}

function ToastSection() {
  const addToast = (
    type: "success" | "info" | "warning" | "error" | "loading",
    title: string,
    description?: string
  ) => {
    toast.add({ type, title, description })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          onClick={() => addToast("success", "Заметка сохранена", "«Список подарков» обновлена.")}
        >
          Success
        </Button>
        <Button
          variant="outline"
          onClick={() => addToast("info", "Приглашение отправлено", "Партнёр получит письмо на почту.")}
        >
          Info
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            addToast("warning", "Черновик не сохранён", "Закройте редактор, чтобы сохранить.")
          }
        >
          Warning
        </Button>
        <Button
          variant="destructive"
          onClick={() =>
            addToast("error", "Не удалось создать заметку", "Код ошибки: NOTE_CREATE_FAILED.")
          }
        >
          Error
        </Button>
        <Button
          variant="outline"
          onClick={() => addToast("loading", "Загружаем событие…", "Это займёт несколько секунд.")}
        >
          Loading
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const id = toast.add({
              title: "Событие удалено",
              description: "«Поход в кино» удалена из календаря.",
              actionProps: {
                children: "Восстановить",
                onClick: () => toast.close(id),
              },
            })
          }}
        >
          С действием
        </Button>
      </div>
      <Toaster />
    </div>
  )
}

const overlaySections = [
  { title: "Dialog", description: "Диалог по центру: форма, футер, вариант без крестика.", body: <DialogSection /> },
  {
    title: "AlertDialog",
    description: "Предупреждение с медиа-иконкой и компактный вариант size=\"sm\".",
    body: <AlertDialogSection />,
  },
  { title: "Sheet", description: "Боковые и краевые панели: все четыре стороны.", body: <SheetSection /> },
  { title: "Drawer", description: "Шторки: снизу со свайп-ручкой и сбоку.", body: <DrawerSection /> },
  {
    title: "DropdownMenu",
    description: "Меню: пункты, shortcut, disabled, checkbox, radio-группа, подменю, destructive.",
    body: <DropdownMenuSection />,
  },
  {
    title: "Popover и Tooltip",
    description: "Popover с заголовком и Tooltip с подсказкой у кнопки и иконки.",
    body: <PopoverTooltipSection />,
  },
  {
    title: "Toast",
    description: "Уведомления всех типов и вариант с действием. Появляются справа снизу.",
    body: <ToastSection />,
  },
] as const

export function DesignReviewOverlays() {
  return (
    <>
      {overlaySections.map(({ title, description, body }) => (
        <section key={title} className="flex flex-col gap-4 rounded-[var(--radius-card)] bg-surface-card p-5 text-sm text-text-primary shadow-[var(--elevation-card)] ring-1 ring-foreground/5">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-medium">{title}</h2>
            <p className="text-muted-foreground">{description}</p>
          </div>
          {body}
        </section>
      ))}
    </>
  )
}
