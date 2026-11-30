import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const optionalText = z.string().trim().max(400).optional();
/** Campos livres longos (dons, observações, testemunho) não podem ser truncados. */
const optionalLongText = z.string().trim().max(2000).optional();
const optionalDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

const schema = z.object({
  full_name: z.string().trim().min(3).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(30).optional().default(""),
  password: z.string().min(8).max(72),
  /** Ficha completa opcional preenchida pelo cadastro guiado. */
  profile: z
    .object({
      church_function: z
        .enum(["pastor", "apascentador", "lider", "diacono", "obreiro", "membro"])
        .optional(),
      church_id: z.string().uuid().optional(),
      gender: optionalText,
      marital_status: optionalText,
      spouse_name: optionalText,
      birth_date: optionalDate,
      wedding_date: optionalDate,
      profession: optionalText,
      zip_code: optionalText,
      street: optionalText,
      street_number: optionalText,
      complement: optionalText,
      neighborhood: optionalText,
      city: optionalText,
      state: optionalText,
      conversion_date: optionalDate,
      baptism_date: optionalDate,
      baptism_church: optionalText,
      is_baptized: z.boolean().optional(),
      membership_type: optionalText,
      membership_status: optionalText,
      membership_end_date: optionalDate,
      previous_church: optionalText,
      member_since: optionalDate,
      father_name: optionalText,
      mother_name: optionalText,
      gifts: optionalLongText,
      availability: optionalLongText,
      allergies: optionalText,
      health_notes: optionalLongText,
      blood_type: optionalText,
      has_children: z.boolean().optional(),
      children_count: z.number().int().min(0).max(30).optional(),
      notes: optionalLongText,
      bio: optionalLongText,
    })
    .partial()
    .optional(),
});


/**
 * Cria a conta de acesso de um novo membro (auth + perfil).
 * Somente admin geral: a verificação usa o cliente autenticado do chamador,
 * antes de qualquer uso do cliente privilegiado.
 */
export const createMemberAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => schema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin_geral",
    });
    if (roleError) throw new Error("Não foi possível validar suas permissões.");
    if (!isAdmin) throw new Error("Apenas o administrador geral pode criar membros.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name },
    });

    if (error) {
      if (error.message.includes("already registered")) {
        throw new Error("Este e-mail já está cadastrado na plataforma.");
      }
      throw new Error(error.message);
    }
    const userId = created.user?.id;
    if (!userId) throw new Error("Conta criada sem identificador.");

    // A ficha é criada aqui (upsert) para não depender de gatilho no schema auth:
    // sem isso, o update não encontrava linha e o membro nunca aparecia na lista.
    const extra = Object.fromEntries(
      Object.entries(data.profile ?? {}).filter(
        ([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0),
      ),
    );
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .upsert(
        {
          id: userId,
          full_name: data.full_name,
          email: data.email,
          phone: data.phone || null,
          ...extra,
        } as any,
        { onConflict: "id" },
      );
    if (profileError) throw new Error(profileError.message);

    // Papel padrão de acesso à plataforma.
    // (upsert com onConflict "user_id,role" falhava sem aviso: não há essa chave única)
    const { data: jaMembro } = await supabaseAdmin
      .from("user_roles")
      .select("id")
      .eq("user_id", userId)
      .eq("role", "membro")
      .is("ministry_id", null)
      .is("mesa_id", null)
      .limit(1);
    if (!jaMembro?.length) {
      await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: "membro" } as never);
    }



    return { id: userId };
  });

/** Entrada da atualização de credenciais (e-mail e/ou senha) de um membro. */
const credentialsSchema = z
  .object({
    user_id: z.string().uuid(),
    email: z.string().trim().email().max(255).optional(),
    password: z.string().min(8).max(72).optional(),
  })
  .refine((v) => Boolean(v.email || v.password), {
    message: "Informe um novo e-mail ou uma nova senha.",
  });

/**
 * Atualiza e-mail e/ou senha de acesso de um membro (somente admin geral).
 * A permissão é validada com o cliente autenticado do chamador antes de
 * carregar o cliente privilegiado — nunca confiar no que vem do cliente.
 */
export const updateMemberCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => credentialsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin_geral",
    });
    if (roleError) throw new Error("Não foi possível validar suas permissões.");
    if (!isAdmin) throw new Error("Apenas o administrador geral pode alterar credenciais.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const payload: { email?: string; password?: string; email_confirm?: boolean } = {};
    if (data.email) {
      payload.email = data.email;
      // Sem confirmação automática o membro ficaria sem acessar até validar o e-mail.
      payload.email_confirm = true;
    }
    if (data.password) payload.password = data.password;

    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, payload);
    if (error) throw new Error(error.message);

    // Mantém a ficha em sincronia com o e-mail de acesso.
    if (data.email) {
      const { error: profileError } = await supabaseAdmin
        .from("profiles")
        .update({ email: data.email } as never)
        .eq("id", data.user_id);
      if (profileError) throw new Error(profileError.message);
    }

    return { ok: true };
  });

/** Papéis de acesso administráveis pelo admin geral. */
const ROLE_VALUES = [
  "admin_geral",
  "admin_livraria",
  "admin_cantina",
  "admin_kids",
  "membro",
] as const;

const rolesSchema = z.object({
  user_id: z.string().uuid(),
  roles: z.array(z.enum(ROLE_VALUES)).max(ROLE_VALUES.length),
});

/**
 * Define os papéis globais de um membro (somente admin geral).
 * Papéis vinculados a ministério/mesa não são tocados aqui: eles dependem de
 * um contexto (ministry_id/mesa_id) que é gerido nas próprias páginas.
 */
export const updateMemberRoles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => rolesSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin_geral",
    });
    if (roleError) throw new Error("Não foi possível validar suas permissões.");
    if (!isAdmin) throw new Error("Apenas o administrador geral pode alterar permissões.");
    // Evita que o último admin remova o próprio acesso e trave a plataforma.
    if (data.user_id === context.userId && !data.roles.includes("admin_geral")) {
      throw new Error("Você não pode remover o seu próprio acesso de administrador geral.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error: delError } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", data.user_id)
      .in("role", [...ROLE_VALUES])
      .is("ministry_id", null)
      .is("mesa_id", null);
    if (delError) throw new Error(delError.message);

    if (data.roles.length > 0) {
      // Os papéis globais acabaram de ser apagados acima: um insert simples basta.
      // (Não há chave única só em user_id+role, então upsert com onConflict falhava.)
      const { error: insError } = await supabaseAdmin
        .from("user_roles")
        .insert(data.roles.map((role) => ({ user_id: data.user_id, role })) as never);
      if (insError) throw new Error(insError.message);
    }

    return { ok: true };
  });

const adminSchema = z.object({
  user_id: z.string().uuid(),
  admin: z.boolean(),
});

/**
 * Concede ou retira o papel de administrador geral (acesso total, igual ao de
 * quem concede). Só um admin geral pode fazer isso; ninguém retira o próprio
 * acesso e a plataforma nunca fica sem administrador.
 */
export const definirAdminGeral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => adminSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin_geral",
    });
    if (roleError) throw new Error("Não foi possível validar suas permissões.");
    if (!isAdmin) throw new Error("Apenas um administrador pode escolher administradores.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: perfil, error: perfilError } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("id", data.user_id)
      .maybeSingle();
    if (perfilError) throw new Error(perfilError.message);
    if (!perfil) throw new Error("Membro não encontrado.");

    if (data.admin) {
      // A única chave única é (user_id, role, ministry_id, mesa_id): com os dois
      // nulos ela não impede duplicata, então conferimos antes de inserir.
      const { data: existente, error: exError } = await supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", data.user_id)
        .eq("role", "admin_geral")
        .is("ministry_id", null)
        .is("mesa_id", null)
        .limit(1);
      if (exError) throw new Error(exError.message);
      if (!existente?.length) {
        const { error } = await supabaseAdmin
          .from("user_roles")
          .insert({ user_id: data.user_id, role: "admin_geral" } as never);
        if (error) throw new Error(error.message);
      }
      return { ok: true };
    }

    if (data.user_id === context.userId) {
      throw new Error("Você não pode retirar o seu próprio acesso de administrador.");
    }
    const { count, error: countError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id", { count: "exact", head: true })
      .eq("role", "admin_geral")
      .is("ministry_id", null)
      .is("mesa_id", null);
    if (countError) throw new Error(countError.message);
    if ((count ?? 0) <= 1) throw new Error("A plataforma precisa ter pelo menos um administrador.");

    const { error } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", data.user_id)
      .eq("role", "admin_geral")
      .is("ministry_id", null)
      .is("mesa_id", null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
