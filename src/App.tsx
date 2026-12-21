import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ScrollToTop from "./components/ScrollToTop";
import WalkInPopup from "./components/WalkInPopup";
import { WalkInPopupProvider, useWalkInPopup } from "./context/WalkInPopupContext";
import { CartProvider } from "./context/CartContext";
import WeekendOpenPopup from "./components/WeekendOpenPopup";
import AnniversaryPopup from "./components/AnniversaryPopup";
import ChristmasOpeningHoursPopup from "./components/ChristmasOpeningHoursPopup";
import Cart from "./components/Cart";

import Index from "./pages/Index";
import About from "./pages/About";
import Menu from "./pages/Menu";
import Gallery from "./pages/Gallery";
import Events from "./pages/Events";
import Blogs from "./pages/Blogs";
import BlogDetail from "./pages/BlogDetail";
import Contact from "./pages/Contact";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const AppContent = () => {
  const { isOpen, closePopup } = useWalkInPopup();

  return (
    <BrowserRouter>
      <ScrollToTop />
      <WeekendOpenPopup />
      <AnniversaryPopup />
      <ChristmasOpeningHoursPopup />
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/about" element={<About />} />
        <Route path="/menu" element={<Menu />} />
        <Route path="/gallery" element={<Gallery />} />
        <Route path="/events" element={<Events />} />
        <Route path="/blogs" element={<Blogs />} />
        <Route path="/blogs/:slug" element={<BlogDetail />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <WalkInPopup isOpen={isOpen} onClose={closePopup} />
      <Cart />
    </BrowserRouter>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <CartProvider>
        <WalkInPopupProvider>
          <AppContent />
        </WalkInPopupProvider>
      </CartProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
