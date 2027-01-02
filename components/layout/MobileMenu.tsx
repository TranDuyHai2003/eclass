"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { HomeSidebar } from "@/components/home/HomeSidebar";
import { MobileSearchBar } from "./MobileSearchBar";
import { StudentViewButton } from "./StudentViewButton";
import { SoundToggle } from "@/components/game/SoundToggle";

interface MobileMenuProps {
  user?: any;
}

export function MobileMenu({ user }: MobileMenuProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <button aria-label="Mở menu" className="p-2.5 -ml-2.5 text-gray-600 hover:text-blue-700 transition-colors active:scale-95 transition-transform">
            <Menu className="w-6 h-6" />
          </button>
        </SheetTrigger>
        <SheetContent
          side="left"
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="p-0 border-none bg-white w-[280px] sm:w-[320px] shadow-2xl"
        >
          <div className="flex flex-col h-full">
            <SheetHeader className="p-8 border-b bg-slate-50/50 relative overflow-hidden">
               {/* Background Glow */}
               <div className="absolute -top-10 -left-10 w-32 h-32 bg-blue-100/50 blur-3xl rounded-full" />
               
               <SheetTitle className="flex items-center gap-3 relative z-10">
                 <div className="flex items-center justify-center">
                    <img src="/logo-96.webp" width={85} height={96} alt="Logo" className="h-8 w-auto object-contain" />
                 </div>
                 <div className="flex flex-col items-start">
                    <span className="text-base font-extrabold text-slate-900 tracking-tight leading-none">
                      Thật Dễ Học Toán
                    </span>
                    <span className="text-xs font-bold text-blue-600 mt-1">Lớp Toán thầy Đức</span>
                 </div>
               </SheetTitle>
            </SheetHeader>
            
            <div className="flex-1 py-4 overflow-y-auto custom-scrollbar">
              <MobileSearchBar onSearch={() => setOpen(false)} />
              
              <div className="mt-6 space-y-3 px-4 pb-10">
                {(user?.role === "TEACHER" || user?.role === "ADMIN") && <StudentViewButton onClick={() => setOpen(false)} />}
                <HomeSidebar user={user} onClick={() => setOpen(false)} />
                {user?.role === "STUDENT" && (
                  <div className="flex min-h-11 items-center justify-between px-3 text-sm font-bold text-slate-600 sm:hidden">
                    Âm thanh <SoundToggle />
                  </div>
                )}
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
