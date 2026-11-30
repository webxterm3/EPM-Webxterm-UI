'use client';

import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { PermissionsProvider } from "@/contexts/PermissionsContext";
import { BrandingProvider } from "@/contexts/BrandingContext";
import "./globals.css";

const queryClient = new QueryClient();

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/icon.png" type="image/png" />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <BrandingProvider>
            <ThemeProvider>
              <AuthProvider>
                {/* Inside AuthProvider: it reads the permission set off the
                    signed-in user rather than computing one from the role
                    string, so it has nothing to say until there is a user. */}
                <PermissionsProvider>
                  <TooltipProvider>
                    <Toaster />
                    <Sonner />
                    {children}
                  </TooltipProvider>
                </PermissionsProvider>
              </AuthProvider>
            </ThemeProvider>
          </BrandingProvider>
        </QueryClientProvider>
      </body>
    </html>
  );
}
