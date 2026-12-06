"use client"

import {
  CalendarIcon,
  ChevronRightIcon,
  HomeIcon,
  ListIcon,
  PlusIcon,
  SettingsIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar"

// Демонстрация в собственном SidebarProvider: свёртывание по кнопке и Cmd/Ctrl+B.
export function DesignReviewSidebar() {
  return (
    <section className="flex flex-col gap-4 overflow-hidden rounded-[var(--radius-card)] text-sm ring-1 ring-foreground/5">
      <div className="flex flex-col gap-1 p-5 pb-0">
        <h2 className="text-base font-medium">Sidebar</h2>
        <p className="text-muted-foreground">
          Полный пример: сворачивание по SidebarTrigger или Cmd/Ctrl+B, меню с бейджем, подменю и
          скелетоны загрузки. На мобильной ширине открывается как Sheet.
        </p>
      </div>
      <SidebarProvider className="min-h-[480px] rounded-[var(--radius-card)] border">
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton size="lg" isActive tooltip="Couples Dashboard">
                  <HomeIcon />
                  <span>Couples Dashboard</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton tooltip="Главная">
                      <HomeIcon />
                      <span>Главная</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton tooltip="Заметки" isActive>
                      <ListIcon />
                      <span>Заметки</span>
                    </SidebarMenuButton>
                    <SidebarMenuBadge>12</SidebarMenuBadge>
                    <SidebarMenuSub>
                      <SidebarMenuSubItem>
                        <SidebarMenuSubButton isActive>
                          <span>Моё</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                      <SidebarMenuSubItem>
                        <SidebarMenuSubButton>
                          <span>Общее</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    </SidebarMenuSub>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton tooltip="События">
                      <CalendarIcon />
                      <span>События</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>Скоро</SidebarGroupLabel>
              <SidebarGroupAction render={<Button size="icon-xs" variant="ghost" aria-label="Добавить" />}>
                <PlusIcon />
              </SidebarGroupAction>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuSkeleton showIcon />
                  <SidebarMenuSkeleton showIcon />
                  <SidebarMenuSkeleton />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Настройки">
                  <SettingsIcon />
                  <span>Настройки</span>
                  <ChevronRightIcon className="ml-auto" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset>
          <header className="flex h-12 items-center gap-2 border-b px-4">
            <SidebarTrigger />
            <SidebarSeparator orientation="vertical" className="h-4" />
            <span className="text-muted-foreground text-sm">SidebarInset с SidebarTrigger</span>
          </header>
          <div className="flex flex-1 items-start p-4">
            <Input placeholder="Поиск по заметкам…" className="max-w-xs" />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </section>
  )
}
