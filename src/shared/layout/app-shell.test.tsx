import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";

const auth = vi.hoisted(() => ({
  value: {
    status: "authenticated" as const,
    session: {
      accessToken: "token",
      expiresAtUtc: "2099-01-01T00:00:00Z",
      csrfToken: null,
      user: {
        id: "user-1",
        username: "maria",
        email: "maria@example.com",
        name: "María",
        lastname: "Pérez",
        enabled: true,
        roles: ["Employee"],
      },
    },
    signOut: vi.fn(async () => undefined),
  },
}));

vi.mock("../../features/auth/auth-provider", () => ({
  useAuth: () => auth.value,
}));

afterEach(() => {
  auth.value.session.user.roles = ["Employee"];
  vi.clearAllMocks();
});

function renderShell(roles: string[] = ["Employee"], path = "/sales") {
  auth.value.session.user.roles = roles;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppShell />} path="*">
          <Route element={<div>Contenido de prueba</div>} path="*" />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("AppShell", () => {
  it.each(["/sales/new", "/shipments/reconciliation", "/products", "/finances/loans/1"])(
    "muestra la calculadora en %s", (path) => {
      renderShell(["Admin"], path);
      expect(screen.getByRole("button", { name: "Abrir calculadora" })).toBeVisible();
    },
  );

  it("deja la calculadora fuera de las otras secciones", () => {
    renderShell(["Admin"], "/clients");
    expect(screen.queryByRole("button", { name: "Abrir calculadora" })).not.toBeInTheDocument();
  });

  it("calcula con el teclado y los botones, y devuelve el foco al cerrar", async () => {
    const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
    const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
      close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
    });
    try {
      const user = userEvent.setup();
      localStorage.removeItem("pw-calculator-history:user-1");
      const sales = renderShell();
      const trigger = screen.getByRole("button", { name: "Abrir calculadora" });
      await user.click(trigger);
      const dialog = screen.getByRole("dialog", { name: "Calculadora" });
      const result = within(dialog).getByLabelText("Resultado");
      await user.keyboard("1,25+2,5{Enter}");
      expect(result).toHaveTextContent("3,75");
      await user.click(within(dialog).getByRole("button", { name: "Dividir" }));
      await user.click(within(dialog).getByRole("button", { name: "0" }));
      await user.click(within(dialog).getByRole("button", { name: "Calcular resultado" }));
      expect(result).toHaveTextContent("Error");
      await user.keyboard("2*4");
      await user.click(within(dialog).getByRole("button", { name: "Calcular resultado" }));
      expect(result).toHaveTextContent("8");
      await user.click(within(dialog).getByRole("button", { name: "Limpiar" }));
      await user.click(within(dialog).getByRole("button", { name: "1" }));
      await user.keyboard("+2{Enter}");
      expect(result).toHaveTextContent(/^3$/);

      await user.keyboard("{Delete}");
      await user.keyboard("900+1200+1300+100");
      expect(within(dialog).getByLabelText("Operación")).toHaveTextContent(/^900 \+ 1200 \+ 1300 \+ 100$/);
      await user.keyboard("{Enter}");
      expect(result).toHaveTextContent(/^3500$/);
      expect(within(dialog).queryByLabelText("Operación")).not.toBeInTheDocument();
      await user.keyboard("{Delete}");
      await user.keyboard("12345678901,23+0{Enter}");
      expect(result).toHaveTextContent(/^12345678901,23$/);
      await user.keyboard("{Delete}");
      await user.keyboard("1/3{Enter}");
      expect(result).toHaveTextContent(/^0,3333$/);
      await user.keyboard("*3{Enter}");
      expect(result).toHaveTextContent(/^1$/);

      within(dialog).getByRole("button", { name: "2" }).focus();
      await user.keyboard("{Enter}");
      expect(result).toHaveTextContent(/^2$/);
      await user.keyboard("{Escape}");
      expect(dialog).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();

      await user.click(trigger);
      await user.keyboard(Array.from({ length: 21 }, (_, index) => `{Delete}${index + 1}+1{Enter}`).join(""));
      sales.unmount();

      renderShell(["Employee"], "/shipments");
      await user.click(screen.getByRole("button", { name: "Abrir calculadora" }));
      await user.click(screen.getByText("Historial"));
      const history = within(screen.getByRole("list", { name: "Cálculos recientes" })).getAllByRole("listitem");
      expect(history).toHaveLength(20);
      expect(history[0]).toHaveTextContent("21 + 1");
      expect(history.at(-1)).toHaveTextContent("2 + 1");
    } finally {
      cleanup();
      localStorage.removeItem("pw-calculator-history:user-1");
      if (showModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showModal);
      else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
      if (close) Object.defineProperty(HTMLDialogElement.prototype, "close", close);
      else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    }
  });

  it("opens the tablet menu and closes it with Escape", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByRole("button", { name: "Abrir navegación" }));
    expect(
      screen.getByRole("dialog", { name: "Menú de navegación" }),
    ).toBeVisible();
    expect(
      within(
        screen.getByRole("dialog", { name: "Menú de navegación" }),
      ).getByRole("navigation", { name: "Navegación principal" }),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Menú de navegación" }),
    ).not.toBeInTheDocument();
  });

  it("closes the mobile drawer when the backdrop is clicked", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByRole("button", { name: "Abrir navegación" }));
    await user.click(screen.getByRole("presentation"));

    expect(
      screen.queryByRole("dialog", { name: "Menú de navegación" }),
    ).not.toBeInTheDocument();
  });

  it("marks the current route and omits admin links for Employee", () => {
    renderShell(["Employee"], "/sales");

    expect(
      screen.getByRole("img", { name: "Pretty Woman Boutique" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("María Pérez")).toHaveLength(1);
    expect(
      within(
        screen.getByRole("button", { name: "Abrir perfil de María Pérez" }),
      ).getByText("Ventas"),
    ).toBeVisible();
    expect(screen.getAllByText("Operación")).toHaveLength(2);
    const themeButton = screen.getByRole("button", { name: /modo oscuro/i });
    expect(themeButton).toHaveAttribute("aria-pressed", "false");
    expect(themeButton.querySelector(".pw-theme-switch")).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).queryByRole("button", {
        name: "Cerrar sesión",
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ventas" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Envíos" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Usuarios" }),
    ).not.toBeInTheDocument();
  });

  it("keeps sign out in the sidebar profile menu", async () => {
    const user = userEvent.setup();
    renderShell(["Admin"]);

    await user.click(
      screen.getByRole("button", { name: "Abrir perfil de María Pérez" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Cerrar sesión" }),
    ).toBeVisible();

    await user.click(screen.getByRole("menuitem", { name: "Cerrar sesión" }));
    expect(auth.value.signOut).toHaveBeenCalledOnce();
  });
});
