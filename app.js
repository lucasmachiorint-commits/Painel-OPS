
// Instâncias dos novos gráficos do Relatório Diagnóstico 2.0
let diagChartTopMotivos = null;
let diagChartEfetBarras = null;
let diagChartAtraso = null;
﻿// ============================================================
// SELF-HEALING STORAGE & GLOBAL ERROR DIAGNOSTICS
// ============================================================
window.addEventListener('error', function(event) {
    console.error('[Painel OPS Diagnostic]', {
        message: event.message,
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error
    });
});

(function() {
    try {
        const keys = Object.keys(localStorage);
        for (const k of keys) {
            if (k.startsWith('sb-') || k.includes('auth') || k.includes('token') || k === 'capacity_fte_hub_state') {
                const val = localStorage.getItem(k);
                if (val && typeof val === 'string') {
                    try {
                        JSON.parse(val);
                    } catch (_) {
                        console.warn('[SelfHealing] Removendo chave com JSON corrompido do localStorage:', k);
                        localStorage.removeItem(k);
                    }
                }
            }
        }
    } catch (_) {}
})();

// ============================================================
// SUPABASE AUTH CONFIGURATION
// ============================================================
// Substitua pelas credenciais do seu projeto no Supabase Dashboard
const SUPABASE_URL = 'https://maguyzjhldcgpcvkvkqe.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1hZ3V5empobGRjZ3Bjdmt2a3FlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ2NTU0MDMsImV4cCI6MjEwMDIzMTQwM30.Ow9xruE1qAFTX3mqELERxrY3CRBOdV_n4MoXXhtt3Y8';

// Configuração isolada de autenticação para Homologação (HML)
const HML_AUTH_STORAGE_KEY = 'sb-painel-ops-hml-auth-token';
const HML_ACTIVITY_STORAGE_KEY = 'painel_ops_hml_last_activity';
const HML_SESSION_ACTIVE_KEY = 'painel_ops_hml_session_active';

let supabaseClient = null;
let realtimeChannel = null;
if (window.supabase) {
    try {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: {
                storageKey: HML_AUTH_STORAGE_KEY,
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true
            }
        });
    } catch (err) {
        console.warn('Erro ao inicializar Supabase Client em HML:', err);
    }
}

// ============================================================
// RBAC - CONTROLE DE ACESSO BASEADO EM PERFIS E EQUIPES
// ============================================================
let currentUser = {
    nome: 'Visitante',
    email: '',
    perfil: 'CONSULTA',  // 'ADMIN' | 'OPERADOR' | 'CONSULTA'
    assignedTeam: ''     // Equipe vinculada via e-mail (ex: 'Backoffice')
};

// Hierarquia de permissões: CONSULTA < OPERADOR < ADMIN
function verificarPermissao(perfilMinimo) {
    const hierarquia = { 'CONSULTA': 0, 'OPERADOR': 1, 'ADMIN': 2 };
    return (hierarquia[currentUser.perfil] || 0) >= (hierarquia[perfilMinimo] || 0);
}

// Verifica se o usuário atual tem permissão para editar uma área/equipe específica
function podeEditarArea(areaName) {
    if (currentUser.perfil === 'ADMIN') return true;
    if (currentUser.perfil === 'CONSULTA') return false;
    if (currentUser.perfil === 'OPERADOR') {
        if (!currentUser.assignedTeam) return false; // Sem equipe atribuída = somente leitura
        if (!areaName || areaName === 'Sem Equipe' || areaName === 'Outros') return false;
        return currentUser.assignedTeam.toLowerCase().trim() === areaName.toLowerCase().trim();
    }
    return false;
}

// Atualiza a equipe atribuída ao currentUser a partir do e-mail cadastrado em state.responsaveis ou state.teamHierarchy
function refreshCurrentUserAssignedTeam() {
    if (!currentUser.email) {
        currentUser.assignedTeam = '';
        return;
    }
    const userEmail = currentUser.email.toLowerCase().trim();
    const userNome = (currentUser.nome || '').toLowerCase().trim();

    // 1. Procurar em state.responsaveis por e-mail
    const matchedResp = (state.responsaveis || []).find(r => r.email && r.email.toLowerCase().trim() === userEmail);
    if (matchedResp && matchedResp.area) {
        currentUser.assignedTeam = matchedResp.area;
        return;
    }

    // 2. Procurar em state.teamHierarchy por coordenadorEmail ou coordenadorNome
    currentUser.assignedTeam = '';
    for (const [teamName, teamData] of Object.entries(state.teamHierarchy || {})) {
        if (!teamData) continue;
        if (teamData.coordenadorEmail && teamData.coordenadorEmail.toLowerCase().trim() === userEmail) {
            currentUser.assignedTeam = teamName;
            return;
        }
        if (teamData.coordenador && teamData.coordenador.toLowerCase().trim() === userNome) {
            currentUser.assignedTeam = teamName;
            return;
        }
    }
}

// Varre o DOM e oculta/exibe elementos conforme o perfil do usuário
function aplicarPerfilDeAcesso() {
    refreshCurrentUserAssignedTeam();
    const perfil = currentUser.perfil;

    // Atualiza barra visual na sidebar / header
    const userNameEl = document.getElementById('userName');
    const userRoleEl = document.getElementById('userRole');
    const userTeamBadgeEl = document.getElementById('userTeamBadge');
    if (userNameEl) userNameEl.textContent = currentUser.nome;
    if (userRoleEl) {
        userRoleEl.textContent = perfil;
        userRoleEl.className = 'user-role-badge role-' + perfil.toLowerCase();
    }
    if (userTeamBadgeEl) {
        if (perfil === 'OPERADOR' && currentUser.assignedTeam) {
            userTeamBadgeEl.textContent = currentUser.assignedTeam;
            userTeamBadgeEl.style.display = 'inline-block';
            userTeamBadgeEl.title = `Equipe vinculada: ${currentUser.assignedTeam}`;
        } else {
            userTeamBadgeEl.style.display = 'none';
        }
    }

    // Sincroniza o seletor de perfil
    const selectProfile = document.getElementById('select-user-profile');
    if (selectProfile) selectProfile.value = perfil;

    // Atualiza classe de perfil no body para controle de restrição CSS (.admin-only)
    if (document.body) {
        document.body.classList.remove('perfil-admin', 'perfil-operador', 'perfil-consulta');
        document.body.classList.add('perfil-' + perfil.toLowerCase());
    }

    // Varre todos os elementos com data-permissao
    document.querySelectorAll('[data-permissao]').forEach(el => {
        if (el.dataset && el.dataset.view === 'balancing') {
            el.style.display = 'none';
            el.setAttribute('data-rbac-hidden', 'true');
            return;
        }
        const permitidos = el.getAttribute('data-permissao').split(',').map(s => s.trim());
        if (permitidos.includes(perfil)) {
            el.style.display = '';
            el.removeAttribute('data-rbac-hidden');
        } else {
            el.style.display = 'none';
            el.setAttribute('data-rbac-hidden', 'true');
        }
    });

    // Controla coluna de seleção em massa (apenas ADMIN)
    const isAdmin = perfil === 'ADMIN';
    document.querySelectorAll('.col-select-admin').forEach(el => {
        el.style.display = isAdmin ? '' : 'none';
    });

    // Controla coluna de ações/excluir (ADMIN e OPERADOR, oculto para CONSULTA)
    const isConsulta = perfil === 'CONSULTA';
    document.querySelectorAll('.col-acao-excluir').forEach(el => {
        el.style.display = isConsulta ? 'none' : '';
    });

    // Controla inputs estáticos de modais e painéis globais
    document.querySelectorAll('#history-month-input, #modal-input-horas-dia, #modal-input-absenteismo, #modal-input-dias-uteis, #modal-input-new-team, #modal-select-team-gerencia, #modal-select-team-diretoria, .access-perfil-select').forEach(el => {
        el.disabled = isConsulta;
        el.style.opacity = isConsulta ? '0.5' : '1';
        el.style.pointerEvents = isConsulta ? 'none' : 'auto';
    });

    // Controla inputs em linhas de atividades com base na área da atividade e perfil
    document.querySelectorAll('tr[data-id]').forEach(tr => {
        const procId = tr.dataset.id;
        const proc = (state.processes || []).find(p => p.id === procId);
        const areaName = proc ? proc.area : (tr.dataset.area || '');
        const canEditThisArea = podeEditarArea(areaName);
        const isRowDisabled = isConsulta || !canEditThisArea;

        tr.querySelectorAll('.input-volume, .input-minutes, .input-qtd, .input-backlog-volume, .input-area-allocation, .select-review-status, .input-activity-name-cell, .select-activity-team-cell, .select-activity-resp-cell, .input-activity-product-cell, .select-activity-add-resp, .cadastros-row-checkbox, .cb-activity-rpa').forEach(el => {
            el.disabled = isRowDisabled;
            el.style.pointerEvents = isRowDisabled ? 'none' : 'auto';
            el.style.opacity = isRowDisabled ? '0.6' : '1';
        });

        tr.querySelectorAll('.cb-activity-rpa').forEach(cb => {
            const lbl = cb.closest('label');
            if (lbl) {
                lbl.style.pointerEvents = isRowDisabled ? 'none' : 'auto';
                lbl.style.cursor = isRowDisabled ? 'not-allowed' : 'pointer';
            }
        });

        tr.querySelectorAll('.remove-resp-btn, .btn-delete-activity-cell').forEach(el => {
            el.style.pointerEvents = isRowDisabled ? 'none' : 'auto';
            el.style.display = isRowDisabled ? 'none' : (el.classList.contains('remove-resp-btn') ? 'inline-flex' : 'inline-block');
        });
    });

    // Controla botões de ação e engrenagens na barra lateral e tabelas
    document.querySelectorAll('.btn-config-resp-item').forEach(el => {
        el.style.pointerEvents = isConsulta ? 'none' : 'auto';
        el.style.display = isConsulta ? 'none' : 'inline-block';
    });

    // Controla visibilidade de RPA e Menus de acordo com a região/país
    applyCountryRpaVisibility();
    if (typeof applyModuleVisibility === 'function' && currentModule) {
        applyModuleVisibility();
    }
}

function applyCountryRpaVisibility() {
    const isHsp = currentCountry === 'HISPANA';
    const isAdmin = currentUser.perfil === 'ADMIN';

    // 1. Menu lateral de Histórico / Historial (desativado temporariamente para Hispana)
    const historyMenuItem = document.querySelector('.sidebar-menu .menu-item[data-view="history"]');
    if (historyMenuItem) {
        historyMenuItem.style.display = isHsp ? 'none' : '';
    }

    // 2. Menu lateral de Balanceamento / Balanceo (desativado/ocultado globalmente)
    const balancingMenuItem = document.querySelector('.sidebar-menu .menu-item[data-view="balancing"]');
    if (balancingMenuItem) {
        balancingMenuItem.style.display = 'none';
    }

    // 3. Menu lateral de Automações (RPA) (desativado para Hispana)
    const rpaMenuItem = document.querySelector('.sidebar-menu .menu-item[data-view="automations"]');
    if (rpaMenuItem) {
        rpaMenuItem.style.display = isHsp ? 'none' : '';
    }

    // 4. Cards de KPI no Dashboard
    document.querySelectorAll('.rpa-cluster-card').forEach(el => {
        if (isHsp) {
            el.style.display = 'none';
        } else {
            el.style.display = el.classList.contains('admin-only') && !isAdmin ? 'none' : '';
        }
    });

    // 5. Filtro de RPA em Cadastros
    const rpaFilterGroup = document.querySelector('.cadastros-rpa-filter-group');
    if (rpaFilterGroup) {
        rpaFilterGroup.style.display = isHsp ? 'none' : '';
    }
    const rpaFilterEl = document.getElementById('cadastros-filter-rpa');
    if (rpaFilterEl && isHsp) {
        rpaFilterEl.value = '';
    }

    // 6. Cabeçalho de coluna RPA na tabela de Cadastros
    const rpaHeader = document.querySelector('#cadastros-table th.col-rpa-header') || document.querySelector('#cadastros-table th[data-i18n="th_rpa_automation"]');
    if (rpaHeader) {
        rpaHeader.style.display = isHsp ? 'none' : '';
    }

    // 7. Campo RPA no Modal Nova Atividade
    const modalRpaContainer = document.getElementById('modal-add-rpa-container');
    if (modalRpaContainer) {
        modalRpaContainer.style.display = isHsp ? 'none' : 'flex';
    }

    // 8. Se o usuário estiver em uma tela desativada para Hispana e trocar de país, redireciona para Dashboard
    const currentHash = (window.location.hash || '').replace('#/', '').trim();
    if (isHsp && (currentHash === 'automations' || currentHash === 'history' || currentHash === 'balancing')) {
        switchToView('dashboard');
    }
}

// ============================================================
// MULTI-COUNTRY / REGION CONFIGURATION & I18N
// ============================================================
let currentCountry = localStorage.getItem('painel_ops_current_country') || 'BR'; // 'BR' | 'HISPANA'

const COUNTRY_CONFIG = {
    'BR': {
        code: 'BR',
        name: 'Brasil',
        flag: '🇧🇷',
        locale: 'pt-BR',
        boardStateId: 'hml_default',
        realtimeChannel: 'board-changes-hml',
        storageKey: 'capacity_fte_hub_state_BR'
    },
    'HISPANA': {
        code: 'HISPANA',
        name: 'Hispana (AR, MX, CO)',
        flag: '🌐',
        locale: 'es-LatAm',
        boardStateId: 'hml_hispana',
        realtimeChannel: 'board-changes-hml-hispana',
        storageKey: 'capacity_fte_hub_state_HISPANA'
    }
};

const I18N = {
    'pt-BR': {
        section_overview: 'Geral',
        section_management: 'Gestão',
        section_admin: 'Admin',
        menu_dashboard: 'Dashboard',
        menu_dashboard_title: 'Dashboard Operacional',
        menu_history: 'Histórico',
        menu_history_title: 'Histórico de Volumes',
        menu_cadastros: 'Cadastros',
        menu_cadastros_title: 'Estrutura e Cadastros',
        menu_balancing: 'Balanceamento',
        menu_balancing_title: 'Balanceamento de Backlog',
        menu_automations: 'Automações',
        menu_automations_title: 'Quadro de Automações (RPA)',
        menu_sizing: 'Redimensionamento',
        menu_sizing_title: 'Redimensionamento de Capacidade',
        menu_access: 'Acesso',
        menu_access_title: 'Controle de Acesso e Perfis',
        view_title_dashboard: 'Dashboard',
        view_sub_dashboard: 'Visão operacional de volumes mensais, FTEs requeridos e capacidade por equipe.',
        view_title_history: 'Histórico',
        view_sub_history: 'Snapshots mensais salvos e evolução temporal dos volumes operacionais.',
        view_title_cadastros: 'Cadastros',
        view_sub_cadastros: 'Estrutura organizacional, equipes, colaboradores responsáveis e catálogo de atividades.',
        view_title_balancing: 'Balanceamento',
        view_sub_balancing: 'Planejamento diário de backlog e comparação de capacidade alocada vs. necessária.',
        view_title_automations: 'Automações (RPA)',
        view_sub_automations: 'Quadro analítico de processos robotizados, FTEs absorvidos e horas economizadas.',
        view_title_sizing: 'Redimensionamento de Capacidade',
        view_sub_sizing: 'Dimensionamento de workforce (WFM) com Erlang C, premissas NR17 e governança contratual.',
        view_title_access: 'Controle de Acesso',
        view_sub_access: 'Gestão centralizada de usuários, atribuição de perfis (ADMIN/OPERADOR/CONSULTA) e vinculação de equipes.',
        sizing_import_volumes: 'Importar Volumes (Excel)',
        sizing_recalc: 'Recalcular',
        sizing_restore_defaults: 'Padrões',
        sizing_kpi_pas_voz: 'PAs N1 Voz',
        sizing_kpi_pas_chat: 'PAs N1 Chat',
        sizing_kpi_pas_bo: 'PAs N2 Backoffice',
        sizing_kpi_total_pas: 'Total PAs Requeridas',
        sizing_tab_voz: '1. N1 Voz (Erlang C)',
        sizing_tab_chat: '2. N1 Chat (Paralelo)',
        sizing_tab_bo: '3. N2 Backoffice (Linear)',
        sizing_tab_gov: '4. Governança & Alertas',
        sizing_lbl_vol_voz: 'Volume Mensal (Voz)',
        sizing_lbl_tma_voz: 'TMA - Tempo Médio Atendimento',
        sizing_lbl_sla_meta: 'Meta de Nível de Serviço (SLA)',
        sizing_lbl_tme_max: 'TME Máximo Tolerado',
        sizing_lbl_dmm: 'DMM (% Dia Maior Movimento)',
        sizing_lbl_hmm: 'HMM (% Hora Maior Movimento)',
        sizing_lbl_vol_chat: 'Volume Mensal (Chat)',
        sizing_lbl_tma_chat: 'TMA Chat',
        sizing_lbl_vol_bo: 'Volume Mensal (Backoffice)',
        sizing_lbl_tma_bo: 'TMA Backoffice',
        sizing_lbl_dias_uteis: 'Dias Úteis no Mês',
        sizing_lbl_aumento_pct: 'Aumento % sobre Chamadas / Demanda',
        sizing_lbl_vol_planejado: 'Volume Planejado Contratual',
        sizing_lbl_mes_ref: 'Mês de Referência da Demanda',
        filter_area_title: 'Filtrar por Área / Equipe em todas as telas',
        filter_resp_title: 'Filtrar por Responsável em todas as telas',
        opt_all_areas: 'Todas as Áreas',
        opt_all_resps: 'Todos os Responsáveis',
        btn_publish: 'Publicar para Todos',
        btn_publish_title: 'Publicar sua visão atual como a base oficial para todos os usuários',
        btn_export: 'Exportar Excel',
        btn_export_title: 'Exportar CSV (Excel)',
        btn_print: 'Imprimir / PDF',
        btn_print_title: 'Imprimir / PDF',
        btn_change_pass_title: 'Alterar minha senha',
        btn_logout_title: 'Sair do sistema',
        status_connecting: 'Conectando...',
        status_sync: 'Sincronizado',
        status_offline: 'Offline (Local)',
        kpi_fte_required: 'FTE Atividades',
        kpi_resources_needed: 'Recursos necessários',
        kpi_fte_area: 'FTE da Área',
        kpi_fte_area_sub: 'Total de funcionários',
        kpi_team_in: 'Equipe em',
        kpi_total_activities: 'Total de Atividades',
        kpi_activities_registered: 'Atividades cadastradas',
        kpi_rpa_activities: 'RPA • Atividades',
        kpi_rpa_capacity: 'RPA • Capacity Absorvido',
        kpi_under_construction: 'Em construção',
        kpi_without_time: 'atividade(s) sem tempo',
        kpi_of_activities: 'das atividades',
        kpi_of_capacity: 'do capacity',
        kpi_of_capacity_total: 'do capacity total',
        kpi_demand_in: 'Demanda em',
        kpi_available_capacity: 'Capacidade Disponível',
        kpi_monthly_hours: 'Horas Mensuais',
        kpi_saved_hours: 'Horas Economizadas',
        kpi_total_backlog_hours: 'Total Horas Backlog',
        kpi_hours_required: 'Horas requeridas',
        kpi_fte_required_backlog: 'FTEs Requeridos Backlog',
        kpi_activities_keep: 'Atividades a Manter',
        kpi_keep_execution: 'Manter a execução',
        kpi_activities_stop: 'Atividades a Parar',
        kpi_stop_execution: 'Encerrar execução',
        kpi_activities_start: 'Atividades a Começar',
        kpi_start_execution: 'Novas iniciativas',
        kpi_total_rpa: 'Total de Automações (RPA)',
        kpi_rpa_capacity_fte: 'Capacity Automatizado (FTEs)',
        kpi_saved_hours_month: 'Horas Economizadas / Mês',
        kpi_in_auto_execution: 'em execução automática',
        panel_processes_activities: 'Processos e Atividades',
        panel_activities_catalog: 'Cadastro de Atividades',
        panel_resources_by_area: 'Recursos por Área',
        panel_resources_by_area_desc: 'Insira a quantidade de colaboradores alocados para cada equipe. Clique em um processo na tabela para focar e editar a respectiva equipe.',
        panel_backlog_planning: 'Planejamento de Backlog',
        panel_review_activities: 'Revisão de Atividades',
        panel_automations_rpa: 'Quadro de Automações (RPA)',
        panel_teams: 'Equipes (Áreas)',
        panel_responsaveis: 'Responsáveis',
        panel_activities: 'Cadastro de Atividades',
        th_activity: 'Processo / Atividade',
        th_area: 'Área Responsável',
        th_responsavel: 'Responsável',
        th_volume: 'Volume / Qtd. Mês',
        th_time: 'Tempo (Minutos)',
        th_freq: 'Freq. Execução Mês',
        th_hours: 'Horas / Mês',
        th_fte: 'FTE (%)',
        th_actions: 'Ações',
        th_activity_name: 'Nome da Atividade / Demanda',
        th_team_area: 'Equipe / Área Responsável',
        th_product: 'Produto',
        th_rpa_automation: 'Automação (RPA)',
        th_backlog_volume: 'Volume do Backlog',
        th_hours_required: 'Horas Requeridas',
        th_fte_required: 'FTE Requerido (%)',
        th_current_metric: 'Métrica Atual',
        th_review_action: 'Ação de Revisão (Decisão)',
        th_rpa_proc_name: 'Processo / Atividade Automatizada',
        th_capacity_fte_pct: 'Capacity (FTE / %)',
        lbl_total_filtered: 'Total Filtrado',
        lbl_total_general: 'Total Geral',
        lbl_no_team: 'Sem Equipe',
        lbl_no_resp: 'Sem Responsável',
        lbl_no_coord: 'Sem Coordenador',
        lbl_coord: 'Coord:',
        lbl_other_no_team: 'Outros / Sem Equipe',
        lbl_activities_count: 'atividades',
        lbl_demands_count: 'demandas',
        lbl_members_count: 'integrantes',
        status_stopped_no_fte: 'Parado (Sem FTE)',
        status_routine_fixed: 'Rotina (Fixa)',
        status_inferior: 'Inferior',
        status_superior: 'Superior',
        status_equivalent: 'Equivalente',
        lbl_allocated: 'Alocado:',
        lbl_fte_needed: 'FTE Requerido:',
        btn_toggle_all: 'Recolher Todas',
        btn_toggle_all_expand: 'Expandir Todas',
        btn_delete_selected: 'Excluir Selecionados',
        btn_copy_prd: 'Copiar Dados de PRD',
        btn_import_activities: 'Importar Atividades',
        btn_add_activity: 'Adicionar Atividade',
        btn_clear_filters: 'Limpar',
        btn_import_active_volumes: 'Importar Volumes do Dashboard',
        btn_clear_backlog_volumes: 'Limpar Backlog',
        btn_view_flowchart: 'Ver Fluxograma',
        btn_global_params: 'Padrão Global',
        btn_add: 'Adicionar',
        btn_add_resp_option: '+ Responsável',
        btn_new_team: 'Nova Equipe',
        btn_new_resp: 'Novo Responsável',
        btn_organogram: 'Organograma',
        btn_params: 'Parâmetros',
        lbl_region_country: 'Região / País',
        dropdown_header_region: 'Selecione a Região Operacional',
        placeholder_search_activity: 'Buscar Demanda / Atividade...',
        placeholder_filter_product: 'Filtrar Produto...',
        placeholder_new_resp: 'Novo Responsável',
        placeholder_write_email: 'Escreva o e-mail',
        placeholder_enter_backlog: 'Digite o backlog',
        placeholder_product_opt: 'Produto (Opcional)',
        opt_select_team: 'Selecione a equipe',
        opt_rpa_all: 'RPA: Todos',
        opt_rpa_only: 'Somente RPA',
        opt_rpa_manual: 'Manual (Sem RPA)',
        empty_no_activities: 'Nenhuma atividade cadastrada',
        empty_no_activities_filter: 'Nenhuma atividade cadastrada nesta busca/filtro.',
        empty_no_activities_found: 'Nenhuma atividade encontrada',
        empty_adjust_filters: 'Tente ajustar ou limpar os filtros aplicados acima.',
        empty_no_teams: 'Nenhuma equipe cadastrada.',
        empty_no_responsaveis: 'Nenhum responsável cadastrado.',
        empty_review_desc: 'Cadastre atividades no menu Dashboard para poder revisá-las aqui.',
        empty_rpa_title: 'Nenhuma atividade configurada como RPA / Automação',
        empty_rpa_desc: 'Para adicionar uma atividade ao quadro de Automações, marque a opção RPA no menu Cadastro ou inclua RPA / Robô no nome da atividade.',
        review_keep: 'Manter',
        review_stop: 'Parar',
        review_start: 'Começar',
        toast_country_switched: '🇧🇷 Ambiente alternado para Brasil (Português)',
        modal_title_new_activity: 'Nova Atividade',
        modal_lbl_activity_name: 'Nome da Atividade / Demanda',
        modal_lbl_area: 'Equipe / Área Responsável',
        modal_lbl_resp: 'Responsável',
        modal_lbl_product: 'Produto (Opcional)',
        modal_lbl_rpa: 'Automação (RPA)',
        modal_sub_rpa: 'Marque se esta atividade for executada por robô',
        modal_ph_activity_name: 'Ex: Abertura de chamados...',
        modal_ph_select_area: 'Selecione a área...',
        modal_ph_select_resp: 'Selecione o responsável...',
        modal_ph_product: 'Ex: PEP/Mandala',
        modal_btn_add: 'Adicionar Atividade',
        modal_btn_cancel: 'Cancelar',
        toast_activity_added: 'Atividade adicionada com sucesso!',
        val_activity_name_required: 'Por favor, informe o nome da atividade.',
        val_area_required: 'Por favor, selecione uma equipe / área.',
        lbl_environment: 'Ambiente',
        module_selector_greet: 'Olá, {nome}! Para onde vamos hoje?',
        module_selector_sub: 'Escolha o ambiente que deseja acessar. Você pode trocar a qualquer momento pelo topo da tela.',
        module_atendimento_title: 'Atendimento',
        module_atendimento_desc: 'Redimensionamento de capacidade dos canais de atendimento com Erlang C, NR17 e governança contratual.',
        module_operacoes_title: 'Operações',
        module_operacoes_desc: 'Gestão de FTE e capacidade das equipes operacionais: processos, volumes, histórico e automações.',
        module_cta_atendimento: 'Acessar Atendimento',
        module_cta_operacoes: 'Acessar Operações',
        module_soon_badge: 'Disponível apenas Brasil',
        feature_voz: 'Voz',
        feature_chat: 'Chat',
        feature_backoffice: 'Backoffice',
        feature_projecao: 'Projeção mensal de PAs',
        section_attendance: 'Atendimento',
        btn_toggle_theme: 'Alternar tema',
        btn_logout: 'Sair'
    },
    'es-LatAm': {
        section_overview: 'General',
        section_management: 'Gestión',
        section_admin: 'Admin',
        menu_dashboard: 'Tablero',
        menu_dashboard_title: 'Tablero Operacional',
        menu_history: 'Historial',
        menu_history_title: 'Historial de Volúmenes',
        menu_cadastros: 'Registros',
        menu_cadastros_title: 'Estructura y Registros',
        menu_balancing: 'Balanceo',
        menu_balancing_title: 'Balanceo de Backlog',
        menu_automations: 'Automatizaciones',
        menu_automations_title: 'Panel de Automatizaciones (RPA)',
        menu_sizing: 'Redimensionamiento',
        menu_sizing_title: 'Redimensionamiento de Capacidad',
        menu_access: 'Acceso',
        menu_access_title: 'Control de Acceso y Perfiles',
        view_title_dashboard: 'Tablero',
        view_sub_dashboard: 'Visión operacional de volúmenes mensuales, FTEs requeridos y capacidad por equipo.',
        view_title_history: 'Historial',
        view_sub_history: 'Instantáneas mensuales guardadas y evolución temporal de volúmenes.',
        view_title_cadastros: 'Registros',
        view_sub_cadastros: 'Estructura organizacional, equipos, colaboradores responsables y catálogo de actividades.',
        view_title_balancing: 'Balanceo',
        view_sub_balancing: 'Planificación diaria de backlog y comparación de capacidad asignada vs. requerida.',
        view_title_automations: 'Automatizaciones (RPA)',
        view_sub_automations: 'Panel analítico de procesos robotizados, FTEs absorbidos y horas ahorradas.',
        view_title_sizing: 'Redimensionamiento de Capacidad',
        view_sub_sizing: 'Dimensionamiento de workforce (WFM) con Erlang C, premisas NR17 y gobernanza contractual.',
        view_title_access: 'Control de Acceso',
        view_sub_access: 'Gestión centralizada de usuarios, perfiles (ADMIN/OPERADOR/CONSULTA) y vinculación de equipos.',
        sizing_import_volumes: 'Importar Volúmenes (Excel)',
        sizing_recalc: 'Recalcular',
        sizing_restore_defaults: 'Valores Predeterminados',
        sizing_kpi_pas_voz: 'PAs N1 Voz',
        sizing_kpi_pas_chat: 'PAs N1 Chat',
        sizing_kpi_pas_bo: 'PAs N2 Backoffice',
        sizing_kpi_total_pas: 'Total PAs Requeridas',
        sizing_tab_voz: '1. N1 Voz (Erlang C)',
        sizing_tab_chat: '2. N1 Chat (Paralelo)',
        sizing_tab_bo: '3. N2 Backoffice (Lineal)',
        sizing_tab_gov: '4. Gobernanza y Alertas',
        sizing_lbl_vol_voz: 'Volumen Mensual (Voz)',
        sizing_lbl_tma_voz: 'TMA - Tiempo Medio Atención',
        sizing_lbl_sla_meta: 'Meta de Nivel de Servicio (SLA)',
        sizing_lbl_tme_max: 'TME Máximo Tolerado',
        sizing_lbl_dmm: 'DMM (% Día Mayor Movimiento)',
        sizing_lbl_hmm: 'HMM (% Hora Mayor Movimiento)',
        sizing_lbl_vol_chat: 'Volumen Mensual (Chat)',
        sizing_lbl_tma_chat: 'TMA Chat',
        sizing_lbl_vol_bo: 'Volumen Mensual (Backoffice)',
        sizing_lbl_tma_bo: 'TMA Backoffice',
        sizing_lbl_dias_uteis: 'Días Hábiles en el Mes',
        sizing_lbl_aumento_pct: 'Aumento % sobre Llamadas / Demanda',
        sizing_lbl_vol_planejado: 'Volumen Planificado Contractual',
        sizing_lbl_mes_ref: 'Mes de Referencia de la Demanda',
        filter_area_title: 'Filtrar por Área / Equipo en todas las vistas',
        filter_resp_title: 'Filtrar por Responsable en todas las vistas',
        opt_all_areas: 'Todas las Áreas',
        opt_all_resps: 'Todos los Responsables',
        btn_publish: 'Publicar para Todos',
        btn_publish_title: 'Publicar su vista actual como la base oficial para todos los usuarios',
        btn_export: 'Exportar Excel',
        btn_export_title: 'Exportar CSV (Excel)',
        btn_print: 'Imprimir / PDF',
        btn_print_title: 'Imprimir / PDF',
        btn_change_pass_title: 'Cambiar mi contraseña',
        btn_logout_title: 'Cerrar sesión',
        status_connecting: 'Conectando...',
        status_sync: 'Sincronizado',
        status_offline: 'Offline (Local)',
        kpi_fte_required: 'FTE Actividades',
        kpi_resources_needed: 'Recursos necesarios',
        kpi_fte_area: 'FTE del Área',
        kpi_fte_area_sub: 'Total de empleados',
        kpi_team_in: 'Equipo en',
        kpi_total_activities: 'Total de Actividades',
        kpi_activities_registered: 'Actividades registradas',
        kpi_rpa_activities: 'RPA • Actividades',
        kpi_rpa_capacity: 'RPA • Capacidad Absorbida',
        kpi_under_construction: 'En construcción',
        kpi_without_time: 'actividad(es) sin tiempo',
        kpi_of_activities: 'de las actividades',
        kpi_of_capacity: 'de la capacidad',
        kpi_of_capacity_total: 'de la capacidad total',
        kpi_demand_in: 'Demanda en',
        kpi_available_capacity: 'Capacidad Disponible',
        kpi_monthly_hours: 'Horas Mensuales',
        kpi_saved_hours: 'Horas Ahorradas',
        kpi_total_backlog_hours: 'Total Horas Backlog',
        kpi_hours_required: 'Horas requeridas',
        kpi_fte_required_backlog: 'FTEs Requeridos Backlog',
        kpi_activities_keep: 'Actividades a Mantener',
        kpi_keep_execution: 'Mantener la ejecución',
        kpi_activities_stop: 'Actividades a Detener',
        kpi_stop_execution: 'Finalizar ejecución',
        kpi_activities_start: 'Actividades a Comenzar',
        kpi_start_execution: 'Nuevas iniciativas',
        kpi_total_rpa: 'Total de Automatizaciones (RPA)',
        kpi_rpa_capacity_fte: 'Capacidad Automatizada (FTEs)',
        kpi_saved_hours_month: 'Horas Ahorradas / Mes',
        kpi_in_auto_execution: 'en ejecución automática',
        panel_processes_activities: 'Procesos y Actividades',
        panel_activities_catalog: 'Registro de Actividades',
        panel_resources_by_area: 'Recursos por Área',
        panel_resources_by_area_desc: 'Ingrese la cantidad de colaboradores asignados a cada equipo. Haga clic en un proceso de la tabla para enfocar y editar el equipo correspondiente.',
        panel_backlog_planning: 'Planificación de Backlog',
        panel_review_activities: 'Revisión de Actividades',
        panel_automations_rpa: 'Panel de Automatizaciones (RPA)',
        panel_teams: 'Equipos (Áreas)',
        panel_responsaveis: 'Responsables',
        panel_activities: 'Registro de Actividades',
        th_activity: 'Proceso / Actividad',
        th_area: 'Área Responsable',
        th_responsavel: 'Responsable',
        th_volume: 'Volumen / Cant. Mes',
        th_time: 'Tiempo (Minutos)',
        th_freq: 'Frec. Ejecución Mes',
        th_hours: 'Horas / Mes',
        th_fte: 'FTE (%)',
        th_actions: 'Acciones',
        th_activity_name: 'Nombre de la Actividad / Demanda',
        th_team_area: 'Equipo / Área Responsable',
        th_product: 'Producto',
        th_rpa_automation: 'Automatización (RPA)',
        th_backlog_volume: 'Volumen del Backlog',
        th_hours_required: 'Horas Requeridas',
        th_fte_required: 'FTE Requerido (%)',
        th_current_metric: 'Métrica Actual',
        th_review_action: 'Acción de Revisión (Decisión)',
        th_rpa_proc_name: 'Proceso / Actividad Automatizada',
        th_capacity_fte_pct: 'Capacidad (FTE / %)',
        lbl_total_filtered: 'Total Filtrado',
        lbl_total_general: 'Total General',
        lbl_no_team: 'Sin Equipo',
        lbl_no_resp: 'Sin Responsable',
        lbl_no_coord: 'Sin Coordinador',
        lbl_coord: 'Coord:',
        lbl_other_no_team: 'Otros / Sin Equipo',
        lbl_activities_count: 'actividades',
        lbl_demands_count: 'demandas',
        lbl_members_count: 'integrantes',
        status_stopped_no_fte: 'Inactivo (Sin FTE)',
        status_routine_fixed: 'Rutina (Fija)',
        status_inferior: 'Inferior',
        status_superior: 'Superior',
        status_equivalent: 'Equivalente',
        lbl_allocated: 'Asignado:',
        lbl_fte_needed: 'FTE Requerido:',
        btn_toggle_all: 'Plegar Todas',
        btn_toggle_all_expand: 'Expandir Todas',
        btn_delete_selected: 'Eliminar Seleccionados',
        btn_copy_prd: 'Copiar Datos de PRD',
        btn_import_activities: 'Importar Actividades',
        btn_add_activity: 'Agregar Actividad',
        btn_clear_filters: 'Limpiar',
        btn_import_active_volumes: 'Importar Volúmenes del Tablero',
        btn_clear_backlog_volumes: 'Limpiar Backlog',
        btn_view_flowchart: 'Ver Organigrama',
        btn_global_params: 'Estándar Global',
        btn_add: 'Agregar',
        btn_add_resp_option: '+ Responsable',
        btn_new_team: 'Nuevo Equipo',
        btn_new_resp: 'Nuevo Responsable',
        btn_organogram: 'Organigrama',
        btn_params: 'Parámetros',
        lbl_region_country: 'Región / País',
        dropdown_header_region: 'Seleccione la Región Operativa',
        placeholder_search_activity: 'Buscar Demanda / Actividad...',
        placeholder_filter_product: 'Filtrar Producto...',
        placeholder_new_resp: 'Nuevo Responsable',
        placeholder_write_email: 'Escriba el correo',
        placeholder_enter_backlog: 'Ingrese el backlog',
        placeholder_product_opt: 'Producto (Opcional)',
        opt_select_team: 'Seleccione el equipo',
        opt_rpa_all: 'RPA: Todos',
        opt_rpa_only: 'Solo RPA',
        opt_rpa_manual: 'Manual (Sin RPA)',
        empty_no_activities: 'Ninguna actividad registrada',
        empty_no_activities_filter: 'Ninguna actividad registrada en esta búsqueda/filtro.',
        empty_no_activities_found: 'Ninguna actividad encontrada',
        empty_adjust_filters: 'Intente ajustar o limpiar los filtros aplicados arriba.',
        empty_no_teams: 'Ningún equipo registrado.',
        empty_no_responsaveis: 'Ningún responsable registrado.',
        empty_review_desc: 'Registre actividades en el menú Tablero para poder revisarlas aquí.',
        empty_rpa_title: 'Ninguna actividad configurada como RPA / Automatización',
        empty_rpa_desc: 'Para agregar una actividad al panel de Automatizaciones, marque la opción RPA en el menú Registros o incluya RPA / Robot en el nombre de la actividad.',
        review_keep: 'Mantener',
        review_stop: 'Detener',
        review_start: 'Comenzar',
        toast_country_switched: '🌐 Ambiente cambiado a Hispana (Español)',
        modal_title_new_activity: 'Nueva Actividad',
        modal_lbl_activity_name: 'Nombre de la Actividad / Demanda',
        modal_lbl_area: 'Equipo / Área Responsable',
        modal_lbl_resp: 'Responsable',
        modal_lbl_product: 'Producto (Opcional)',
        modal_lbl_rpa: 'Automatización (RPA)',
        modal_sub_rpa: 'Marque si esta actividad es ejecutada por robot',
        modal_ph_activity_name: 'Ej: Apertura de reclamos...',
        modal_ph_select_area: 'Seleccione el área...',
        modal_ph_select_resp: 'Seleccione el responsable...',
        modal_ph_product: 'Ej: PEP/Mandala',
        modal_btn_add: 'Agregar Actividad',
        modal_btn_cancel: 'Cancelar',
        toast_activity_added: '¡Actividad agregada con éxito!',
        val_activity_name_required: 'Por favor, ingrese el nombre de la actividad.',
        val_area_required: 'Por favor, seleccione un equipo / área.',
        lbl_environment: 'Ambiente',
        module_selector_greet: '¡Hola, {nome}! ¿A dónde vamos hoy?',
        module_selector_sub: 'Elige el entorno al que deseas acceder. Puedes cambiar en cualquier momento desde la parte superior.',
        module_atendimento_title: 'Atención',
        module_atendimento_desc: 'Redimensionamiento de capacidad de los canales de atención con Erlang C, NR17 y gobernanza contractual.',
        module_operacoes_title: 'Operaciones',
        module_operacoes_desc: 'Gestión de FTE y capacidad de los equipos operativos: procesos, volúmenes, historial y automatizaciones.',
        module_cta_atendimento: 'Acceder a Atención',
        module_cta_operacoes: 'Acceder a Operaciones',
        module_soon_badge: 'Disponible solo en Brasil',
        feature_voz: 'Voz',
        feature_chat: 'Chat',
        feature_backoffice: 'Backoffice',
        feature_projecao: 'Proyección mensual de PAs',
        section_attendance: 'Atención',
        btn_toggle_theme: 'Cambiar tema',
        btn_logout: 'Cerrar sesión'
    }
};

function t(key, fallback = '') {
    const locale = COUNTRY_CONFIG[currentCountry]?.locale || 'pt-BR';
    const dict = I18N[locale] || I18N['pt-BR'];
    if (dict && dict[key] !== undefined) return dict[key];
    if (I18N['pt-BR'] && I18N['pt-BR'][key] !== undefined) return I18N['pt-BR'][key];
    return fallback;
}

function toggleCountryDropdown(e) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    const container = document.getElementById('country-selector-header');
    const menu = document.getElementById('country-dropdown-menu');
    if (!container || !menu) return;
    
    const isOpen = container.classList.contains('open') && menu.style.display !== 'none';
    if (isOpen) {
        container.classList.remove('open');
        menu.style.display = 'none';
    } else {
        container.classList.add('open');
        menu.style.display = 'flex';
    }
}

document.addEventListener('click', (e) => {
    const container = document.getElementById('country-selector-header');
    const menu = document.getElementById('country-dropdown-menu');
    if (container && menu && container.classList.contains('open')) {
        if (!container.contains(e.target)) {
            container.classList.remove('open');
            menu.style.display = 'none';
        }
    }
});

async function selectCountry(countryCode, e) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    const container = document.getElementById('country-selector-header');
    const menu = document.getElementById('country-dropdown-menu');
    if (container) container.classList.remove('open');
    if (menu) menu.style.display = 'none';

    if (countryCode === currentCountry) return;
    await switchCountry(countryCode);
}

async function switchCountry(countryCode) {
    if (!COUNTRY_CONFIG[countryCode]) return;

    // 1. Salvar estado atual do país vigente
    saveState();

    // 2. Atualizar estado de país
    currentCountry = countryCode;
    try {
        localStorage.setItem('painel_ops_current_country', countryCode);
    } catch (_) {}

    // 3. Atualizar UI do seletor
    const flagEl = document.getElementById('country-flag-icon');
    const labelEl = document.getElementById('country-name-label');
    if (flagEl) flagEl.textContent = COUNTRY_CONFIG[countryCode].flag;
    if (labelEl) labelEl.textContent = COUNTRY_CONFIG[countryCode].name;

    document.querySelectorAll('.country-dropdown-option').forEach(opt => {
        const c = opt.getAttribute('data-country');
        const check = opt.querySelector('.country-opt-check');
        if (c === countryCode) {
            opt.classList.add('active');
            if (check) check.style.display = 'inline-block';
        } else {
            opt.classList.remove('active');
            if (check) check.style.display = 'none';
        }
    });

    // 4. Carregar estado do novo país (localStorage ou defaults da Hispana)
    loadState();

    // 5. Aplicar tradução
    applyI18n(COUNTRY_CONFIG[countryCode].locale);

    // 6. Atualizar conexão em tempo real se autenticado
    if (window._authUserId) {
        subscribeRealtime();
        try {
            const hasRemoteState = await loadStateFromSupabase();
            if (!hasRemoteState) {
                await saveStateToSupabase();
            }
        } catch (_) {}
    }

    // 7. Re-renderizar todas as telas
    refreshCurrentUserAssignedTeam();
    refreshAllViews();

    // Se o usuário estiver no módulo Atendimento e mudar para Hispana, redirecionar para Operações
    if (countryCode === 'HISPANA' && currentModule === 'atendimento') {
        currentModule = 'operacoes';
        switchToView('dashboard');
        showToast('Ambiente Atendimento disponível apenas para o Brasil. Redirecionado para Operações.', 'info', 4500);
    }

    // Se o overlay seletor estiver aberto, atualizar textos e estado
    const moduleOverlay = document.getElementById('module-selector-overlay');
    if (moduleOverlay && moduleOverlay.style.display !== 'none') {
        showModuleSelector();
    }

    const dict = I18N[COUNTRY_CONFIG[countryCode].locale] || I18N['pt-BR'];
    showToast(dict.toast_country_switched, 'info', 4000);
}

function applyI18n(locale) {
    const dict = I18N[locale] || I18N['pt-BR'];
    document.documentElement.lang = locale === 'es-LatAm' ? 'es' : 'pt-BR';

    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (dict[key]) {
            el.textContent = dict[key];
        }
    });

    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        if (dict[key]) {
            el.setAttribute('title', dict[key]);
        }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (dict[key]) {
            el.setAttribute('placeholder', dict[key]);
        }
    });

    if (typeof VIEW_META !== 'undefined' && VIEW_META) {
        if (locale === 'es-LatAm') {
            if (VIEW_META['dashboard']) {
                VIEW_META['dashboard'].title = dict.view_title_dashboard;
                VIEW_META['dashboard'].section = dict.section_overview;
                VIEW_META['dashboard'].subtitle = dict.view_sub_dashboard;
            }
            if (VIEW_META['history']) {
                VIEW_META['history'].title = dict.view_title_history;
                VIEW_META['history'].section = dict.section_overview;
                VIEW_META['history'].subtitle = dict.view_sub_history;
            }
            if (VIEW_META['cadastros']) {
                VIEW_META['cadastros'].title = dict.view_title_cadastros;
                VIEW_META['cadastros'].section = dict.section_management;
                VIEW_META['cadastros'].subtitle = dict.view_sub_cadastros;
            }
            if (VIEW_META['balancing']) {
                VIEW_META['balancing'].title = dict.view_title_balancing;
                VIEW_META['balancing'].section = dict.section_management;
                VIEW_META['balancing'].subtitle = dict.view_sub_balancing;
            }
            if (VIEW_META['automations']) {
                VIEW_META['automations'].title = dict.view_title_automations;
                VIEW_META['automations'].section = dict.section_management;
                VIEW_META['automations'].subtitle = dict.view_sub_automations;
            }
            if (VIEW_META['access-control']) {
                VIEW_META['access-control'].title = dict.view_title_access;
                VIEW_META['access-control'].section = dict.section_admin;
                VIEW_META['access-control'].subtitle = dict.view_sub_access;
            }
            if (VIEW_META['sizing']) {
                VIEW_META['sizing'].title = dict.view_title_sizing || 'Redimensionamiento de Capacidad';
                VIEW_META['sizing'].section = dict.section_management || 'Gestión';
                VIEW_META['sizing'].subtitle = dict.view_sub_sizing || 'Dimensionamiento de workforce (WFM) con Erlang C, premisas NR17 y gobernanza contractual.';
            }
        } else {
            if (VIEW_META['dashboard']) {
                VIEW_META['dashboard'].title = 'Dashboard';
                VIEW_META['dashboard'].section = 'Geral';
                VIEW_META['dashboard'].subtitle = 'Visão operacional de volumes mensais, FTEs requeridos e capacidade por equipe.';
            }
            if (VIEW_META['history']) {
                VIEW_META['history'].title = 'Histórico';
                VIEW_META['history'].section = 'Geral';
                VIEW_META['history'].subtitle = 'Snapshots mensais salvos e evolução temporal dos volumes operacionais.';
            }
            if (VIEW_META['cadastros']) {
                VIEW_META['cadastros'].title = 'Cadastros';
                VIEW_META['cadastros'].section = 'Gestão';
                VIEW_META['cadastros'].subtitle = 'Estrutura organizacional, equipes, colaboradores responsáveis e catálogo de atividades.';
            }
            if (VIEW_META['balancing']) {
                VIEW_META['balancing'].title = 'Balanceamento';
                VIEW_META['balancing'].section = 'Gestão';
                VIEW_META['balancing'].subtitle = 'Planejamento diário de backlog e comparação de capacidade alocada vs. necessária.';
            }
            if (VIEW_META['automations']) {
                VIEW_META['automations'].title = 'Automações (RPA)';
                VIEW_META['automations'].section = 'Gestão';
                VIEW_META['automations'].subtitle = 'Quadro analítico de processos robotizados, FTEs absorvidos e horas economizadas.';
            }
            if (VIEW_META['sizing']) {
                VIEW_META['sizing'].title = 'Redimensionamento de Capacidade';
                VIEW_META['sizing'].section = 'Gestão';
                VIEW_META['sizing'].subtitle = 'Dimensionamento de workforce (WFM) com Erlang C, premissas NR17 e governança contratual.';
            }
            if (VIEW_META['access-control']) {
                VIEW_META['access-control'].title = 'Controle de Acesso';
                VIEW_META['access-control'].section = 'Administração';
                VIEW_META['access-control'].subtitle = 'Gestão centralizada de usuários, atribuição de perfis (ADMIN/OPERADOR/CONSULTA) e vinculação de equipes.';
            }
        }

        const hashView = (window.location.hash || '').replace('#/', '').trim();
        const activeView = (hashView && VIEW_META[hashView]) ? hashView : 'dashboard';
        if (typeof updateViewHeader === 'function') {
            updateViewHeader(activeView);
        }
    }

    applyCountryRpaVisibility();
}

// DEFAULT HISPANA DATA (AR, MX, CO)
const EXAMPLE_PROCESSES_HISPANA = [
    { id: 'hsp-1', name: 'Dar aviso a los responsables de atención por inconvenientes en la App', area: 'App/Atención', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 21, minutos: 15, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'Finket avisa y desde operaciones damos reportamos a atencion' },
    { id: 'hsp-2', name: 'Actualización de procesos/productos', area: 'Producto/Expansión', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-3', name: 'Soporte en expansión y nuevos productos', area: 'Producto/Expansión', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-4', name: 'Parametrización del conciliador FDELIUS', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 1, minutos: 60, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'Para pruebas y ajustes de reporte' },
    { id: 'hsp-5', name: 'Identificación de procesos de conciliación y armado de flujos', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-6', name: 'Registro en Gsurf de pagos AVON/NATURA', area: 'Tesorería/Operaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 4, minutos: 40, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-7', name: 'Armado de flujo de caja Argentina', area: 'Operaciones/Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 21, minutos: 90, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'Semi automatizado' },
    { id: 'hsp-8', name: 'Armado de flujo de caja México', area: 'Operaciones/Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 21, minutos: 90, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'DataBricks' },
    { id: 'hsp-9', name: 'Levantar requerimientos al equipo de producto por fallas o mejoras del BO de Finket', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 21, minutos: 15, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-10', name: 'Soporte para requerimientos del BCRA', area: 'Operaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 1, minutos: 30, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-11', name: 'Armado y envío de provisión del pendiente por la adquirencia a FIDEM', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 1, minutos: 90, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-12', name: 'Bajada de liquidaciones diarias desde los diferentes portales de los adquirentes', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 21, minutos: 30, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: '(Naranja, Payway, Cabal y Fiserv)' },
    { id: 'hsp-13', name: 'Bajada de liquidaciones mensuales desde los diferentes portales de los adquirentes', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 1, minutos: 30, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: '(Naranja, Payway, Cabal y Fiserv)' },
    { id: 'hsp-14', name: 'Cierre de operaciones de México', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-15', name: 'Cierre de operaciones de Argentina', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'hsp-16', name: 'Acreditación de ganancias a las consultoras', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 1, minutos: 60, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'Desde tesoreria la quieren diaria' },
    { id: 'hsp-17', name: 'Transaccional de Billetera (Transferencias in/out, Pago de Boleta, SIRCUPA, Saldo Final al Conciliaciones)', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 1, minutos: 60, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: '(Finket vs. BIND y Finket vs Saldo final App)' },
    { id: 'hsp-18', name: 'Rendimientos', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'Desde tesoreria la estan reclamando' },
    { id: 'hsp-19', name: 'Pagos a Natura', area: 'Tesorería', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 8, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'Conciliacion que corresponde a operaciones' },
    { id: 'hsp-20', name: 'Pago a las consultoras', area: 'Tesorería', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 0, minutos: 0, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'Tesoreria reclama que es de operaciones' },
    { id: 'hsp-21', name: 'Creation vs adquirencia', area: 'Conciliaciones', responsavel: 'Valeria Sotes', responsaveis: ['Valeria Sotes'], volume: 1, minutos: 120, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false, observacao: 'GLOBAL' }
];

const DEFAULT_TEAMS_HISPANA = [
    'Conciliaciones',
    'Operaciones/Conciliaciones',
    'Tesorería',
    'Tesorería/Operaciones',
    'App/Atención',
    'Producto/Expansión',
    'Operaciones'
];

const DEFAULT_TEAM_HIERARCHY_HISPANA = {
    'Conciliaciones': { gerencia: 'Conciliación y Operaciones', diretoria: 'Operaciones Hispana', coordenador: 'Valeria Sotes', coordenadorEmail: '' },
    'Operaciones/Conciliaciones': { gerencia: 'Conciliación y Operaciones', diretoria: 'Operaciones Hispana', coordenador: 'Valeria Sotes', coordenadorEmail: '' },
    'Tesorería': { gerencia: 'Tesorería', diretoria: 'Operaciones Hispana', coordenador: 'Valeria Sotes', coordenadorEmail: '' },
    'Tesorería/Operaciones': { gerencia: 'Tesorería', diretoria: 'Operaciones Hispana', coordenador: 'Valeria Sotes', coordenadorEmail: '' },
    'App/Atención': { gerencia: 'Atención al Cliente', diretoria: 'Operaciones Hispana', coordenador: 'Valeria Sotes', coordenadorEmail: '' },
    'Producto/Expansión': { gerencia: 'Producto', diretoria: 'Operaciones Hispana', coordenador: 'Valeria Sotes', coordenadorEmail: '' },
    'Operaciones': { gerencia: 'Operaciones Generales', diretoria: 'Operaciones Hispana', coordenador: 'Valeria Sotes', coordenadorEmail: '' }
};

const DEFAULT_RESPONSAVEIS_HISPANA = [
    { name: 'Valeria Sotes', email: '', area: 'Conciliaciones', horasDia: null, absenteismo: null, diasUteis: null }
];

// APPLICATION STATE MANAGEMENT
let state = {
    params: {
        horasDia: 8.0,
        absenteismo: 20,
        diasUteis: 21,
        teamSize: 5.0
    },
    processes: [],
    customAreas: [],
    areaAllocations: {}
};

// CHART INSTANCES
let pieChartInstance = null;
let barChartInstance = null;

// DEFAULT EXAMPLE DATA WITH AREAS
const EXAMPLE_PROCESSES = [
    { id: 'bko-1', name: 'Site Operações - BKO', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 1, minutos: 150, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-2', name: 'Atualização Backlog - Controle de filas', area: 'Backoffice', responsavel: 'Vitoria Silva - Skytel', responsaveis: ['Vitoria Silva - Skytel'], volume: 21, minutos: 25, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-3', name: 'Atualização DO', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 1, minutos: 120, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-4', name: 'Fechamento Contábil (Mensal)', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 1, minutos: 120, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-5', name: 'Sem conta - Reembolsos PEP', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 4, minutos: 60, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-6', name: 'Agenda semanal time Cosméticos', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 4, minutos: 60, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-7', name: 'Apoio atuação terceiros', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 21, minutos: 60, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-8', name: 'Priorização de Atendimentos', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 21, minutos: 20, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-9', name: 'Apoio a Projetos', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: '', minutos: 0, qtdExecucao: '', backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-10', name: 'Manuais da Área', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 1, minutos: 150, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-11', name: 'Monitoria - RPA', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 21, minutos: 90, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: true },
    { id: 'bko-12', name: 'Reembolsos de Cancelamentos', area: 'Backoffice', responsavel: '', responsaveis: [], volume: 21, minutos: 20, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-13', name: 'Reembolsos de Amortização', area: 'Backoffice', responsavel: 'Erika Kimie', responsaveis: ['Erika Kimie'], volume: 2, minutos: 45, qtdExecucao: 2, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-14', name: 'Repasse Matera (Demanda com Dados)', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 21, minutos: 30, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-15', name: 'Amortização Nota de Crédito - Cosméticos', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 8, minutos: 120, qtdExecucao: 8, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-16', name: 'Análise de pagamento não processado - Demandas BKO', area: 'Backoffice', responsavel: '', responsaveis: [], volume: '', minutos: 0, qtdExecucao: '', backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-17', name: 'Reembolsos - Demandas BKO', area: 'Backoffice', responsavel: '', responsaveis: [], volume: '', minutos: 0, qtdExecucao: '', backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-18', name: 'Cancelamento em lote fila N3 – Pagamentos', area: 'Backoffice', responsavel: '', responsaveis: [], volume: '', minutos: 0, qtdExecucao: '', backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-19', name: 'Monitoria - RPA', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 21, minutos: 90, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: true },
    { id: 'bko-20', name: 'Homologação Pag Emana Pay', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: '', minutos: 0, qtdExecucao: '', backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-21', name: 'Agenda semanal time Cosméticos', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 4, minutos: 60, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-22', name: 'Agenda Trabalho – BKO/Conciliação', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 4, minutos: 60, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-23', name: 'Apoio atuação terceiros', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 21, minutos: 60, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-24', name: 'Indicadores de Atendimentos BKO', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 21, minutos: 60, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-25', name: 'Reembolsos PEP - residual amortização', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 1, minutos: 40, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-26', name: 'Avaliação de solicitações de amortização via NC', area: 'Backoffice', responsavel: 'Ana Eugenio', responsaveis: ['Ana Eugenio'], volume: 1, minutos: 20, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-27', name: 'Novação (Função)', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 22, minutos: 10, qtdExecucao: 22, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-28', name: 'Integração (Função)', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 22, minutos: 10, qtdExecucao: 22, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-29', name: 'Prévia - Reembolsos', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 1, minutos: 90, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-30', name: 'Atendimento Cadastro Positivo', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 1, minutos: 40, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-31', name: 'Baixa de Contratos Espólio - Função', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 22, minutos: 20, qtdExecucao: 22, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-32', name: 'Casos críticos (Apoio Jurídico)', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 15, minutos: 60, qtdExecucao: 15, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-33', name: 'Ajuste financeiro', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 4, minutos: 20, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-34', name: 'Estorno / Reembolso', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 20, minutos: 10, qtdExecucao: 20, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-35', name: 'Suporte Cartões', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 22, minutos: 30, qtdExecucao: 22, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-36', name: 'Suporte Faturas', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 22, minutos: 30, qtdExecucao: 22, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-37', name: 'Suporte filas / terceiros', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo'], volume: 60, minutos: 30, qtdExecucao: 60, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-38', name: 'Filas de Pag Emana Pay Dynamics', area: 'Backoffice', responsavel: 'Time Skytel', responsaveis: ['Time Skytel'], volume: 70, minutos: 27, qtdExecucao: 70, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-39', name: 'Filas do Mandala no Zendesk', area: 'Backoffice', responsavel: 'Flaviane - Skytel', responsaveis: ['Flaviane - Skytel'], volume: 6, minutos: 40, qtdExecucao: 6, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-40', name: 'Filas de Banking no Zendesk', area: 'Backoffice', responsavel: 'Flaviane - Skytel', responsaveis: ['Flaviane - Skytel'], volume: 4, minutos: 20, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-41', name: 'Filas do Thundera no Zendesk e Dynamics', area: 'Backoffice', responsavel: 'Flaviane - Skytel', responsaveis: ['Flaviane - Skytel'], volume: 33, minutos: 30, qtdExecucao: 33, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-42', name: 'Fila N3 - Logística (Cartões)', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 12, minutos: 10, qtdExecucao: 12, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-43', name: 'Fila BKO Multibenefícios', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 14, minutos: 10, qtdExecucao: 14, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-44', name: 'Tabulação de Atendimentos', area: 'Backoffice', responsavel: 'Time Skytel', responsaveis: ['Time Skytel'], volume: 21, minutos: 15, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-45', name: 'Extração de relatórios DY', area: 'Backoffice', responsavel: 'Vitoria Amorim - Skytel', responsaveis: ['Vitoria Amorim - Skytel'], volume: 21, minutos: 10, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-46', name: 'Reunião Backoffice', area: 'Backoffice', responsavel: 'Time Skytel', responsaveis: ['Time Skytel'], volume: 4, minutos: 60, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-47', name: 'Abertura de chamados', area: 'Backoffice', responsavel: 'Time Skytel', responsaveis: ['Time Skytel'], volume: 40, minutos: 10, qtdExecucao: 40, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-48', name: 'Processo de reembolso', area: 'Backoffice', responsavel: 'Flaviane - Skytel', responsaveis: ['Flaviane - Skytel'], volume: 20, minutos: 15, qtdExecucao: 20, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-49', name: 'De acordo ajustes', area: 'Backoffice', responsavel: 'Flaviane - Skytel', responsaveis: ['Flaviane - Skytel'], volume: 4, minutos: 20, qtdExecucao: 4, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-50', name: 'Acionamentos das áreas', area: 'Backoffice', responsavel: 'Time Skytel', responsaveis: ['Time Skytel'], volume: 30, minutos: 15, qtdExecucao: 30, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-51', name: 'Report de Produtividade', area: 'Backoffice', responsavel: 'Vitoria Silva - Skytel', responsaveis: ['Vitoria Silva - Skytel'], volume: 21, minutos: 25, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-52', name: 'Tabulação - Cancelamento CAPTA', area: 'Backoffice', responsavel: 'Vanessa - Skytel', responsaveis: ['Vanessa - Skytel'], volume: 21, minutos: 10, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-53', name: 'Tabulação - Cancelamento SAP', area: 'Backoffice', responsavel: 'Vanessa - Skytel', responsaveis: ['Vanessa - Skytel'], volume: 21, minutos: 10, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-54', name: 'Recompras Amortização Proativa', area: 'Backoffice', responsavel: 'Vitoria Amorim - Skytel', responsaveis: ['Vitoria Amorim - Skytel'], volume: 21, minutos: 10, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-55', name: 'Recompras Prorrogação Proativa', area: 'Backoffice', responsavel: 'Vitoria Amorim - Skytel', responsaveis: ['Vitoria Amorim - Skytel'], volume: 21, minutos: 10, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-56', name: 'Priorização de Atendimentos', area: 'Backoffice', responsavel: 'Vanessa - Skytel', responsaveis: ['Vanessa - Skytel'], volume: 30, minutos: 15, qtdExecucao: 30, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-57', name: 'Planilha da Cosméticos - Reparação', area: 'Backoffice', responsavel: 'Vitoria Amorim - Skytel', responsaveis: ['Vitoria Amorim - Skytel'], volume: 321, minutos: 10, qtdExecucao: 321, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-58', name: 'Abertura de Pré-Conta', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 126, minutos: 5, qtdExecucao: 126, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-59', name: 'Abertura de Conta PJ', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel', 'Flaviane - Skytel'], volume: 5, minutos: 30, qtdExecucao: 5, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-60', name: 'Processo de Tangíveis - Cartões', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 22, minutos: 20, qtdExecucao: 22, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-61', name: 'Processo de Tangíveis - Faturas', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 6, minutos: 40, qtdExecucao: 6, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-62', name: 'Atualização OnePage', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 1, minutos: 90, qtdExecucao: 1, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-63', name: 'Gestão de acesso Portal Cloud (Forncedor faturas)', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 16, minutos: 5, qtdExecucao: 16, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-64', name: 'Validação de Faturamento fornecedores', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 2, minutos: 40, qtdExecucao: 2, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-65', name: 'Atualização de Controles', area: 'Backoffice', responsavel: 'Flávio - Skytel', responsaveis: ['Flávio - Skytel'], volume: 5, minutos: 40, qtdExecucao: 5, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-66', name: 'Arquivo FOP', area: 'Backoffice', responsavel: 'Vitoria Amorim - Skytel', responsaveis: ['Vitoria Amorim - Skytel'], volume: 21, minutos: 20, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-67', name: 'Cancelamento de pedidos - Thundera (erros capta)', area: 'Backoffice', responsavel: 'Valdirene Figueredo', responsaveis: ['Valdirene Figueredo', 'Flaviane - Skytel'], volume: 3, minutos: 20, qtdExecucao: 3, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-68', name: 'Cancelamento Capta', area: 'Backoffice', responsavel: '', responsaveis: [], volume: 21, minutos: 30, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-69', name: 'Cancelamento SAP', area: 'Backoffice', responsavel: '', responsaveis: [], volume: 21, minutos: 30, qtdExecucao: 21, backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false },
    { id: 'bko-70', name: 'Baixa de pagamentos não processados', area: 'Backoffice', responsavel: '', responsaveis: [], volume: '', minutos: 0, qtdExecucao: '', backlogVolume: '', allocatedResource: '', reviewStatus: 'Manter', isRpa: false }
];

function getSupabase() {
    if (!supabaseClient && window.supabase && typeof window.supabase.createClient === 'function') {
        try {
            supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
                auth: {
                    storageKey: HML_AUTH_STORAGE_KEY,
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            });
        } catch (err) {
            console.error('Erro ao inicializar Supabase Client:', err);
        }
    }
    return supabaseClient;
}

// AUTHENTICATION LOGIC (SUPABASE)
function formatAuthError(msg) {
    if (!msg) return "Erro ao efetuar login.";
    const lower = String(msg).toLowerCase();
    if (lower.includes("invalid login credentials") || lower.includes("invalid_grant") || lower.includes("invalid credentials")) {
        return "E-mail ou senha incorretos.";
    }
    if (lower.includes("email not confirmed")) {
        return "E-mail ainda não foi confirmado no Supabase. Verifique sua caixa de entrada.";
    }
    if (lower.includes("too many requests") || lower.includes("rate limit")) {
        return "Muitas tentativas de acesso. Por favor, aguarde alguns instantes.";
    }
    if (lower.includes("user not found")) {
        return "Usuário não cadastrado.";
    }
    return msg;
}

// ----------------------------------------------------
// CONTROLE DE INATIVIDADE (30 MINUTOS) E SESSÃO
// ----------------------------------------------------
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutos

function recordUserActivity() {
    if (window._authUserId) {
        localStorage.setItem(HML_ACTIVITY_STORAGE_KEY, String(Date.now()));
    }
}

let _lastActivityThrottled = 0;
function handleUserInteraction() {
    const now = Date.now();
    if (now - _lastActivityThrottled > 5000) {
        _lastActivityThrottled = now;
        recordUserActivity();
    }
}

// Ouvintes globais de atividade
['mousedown', 'keydown', 'touchstart', 'scroll', 'click'].forEach(evt => {
    window.addEventListener(evt, handleUserInteraction, { passive: true });
});

// Verificador periódico de inatividade
setInterval(async () => {
    if (!window._authUserId) return;
    const lastActivity = parseInt(localStorage.getItem(HML_ACTIVITY_STORAGE_KEY) || '0', 10);
    if (lastActivity > 0 && (Date.now() - lastActivity) > INACTIVITY_TIMEOUT_MS) {
        console.log('[Auth] Sessão expirada por inatividade (30 minutos).');
        await handleLogout(true);
    }
}, 15000);

async function handleLogin() {
    hideAuthError();
    hideAuthInfo();
    
    const emailEl = document.getElementById('auth-email');
    const passEl = document.getElementById('auth-password');
    const btnLogin = document.getElementById('btn-auth-login');
    
    const email = emailEl ? emailEl.value.trim() : '';
    const password = passEl ? passEl.value.trim() : '';
    
    if (!email || !password) {
        showAuthError("Por favor, preencha o e-mail e a senha.");
        return;
    }
    
    const client = getSupabase();
    if (!client) {
        showAuthError("Não foi possível conectar ao Supabase. Verifique sua conexão com a internet.");
        return;
    }

    const origText = btnLogin ? btnLogin.textContent : 'Entrar';
    if (btnLogin) {
        btnLogin.disabled = true;
        btnLogin.textContent = 'Entrando...';
    }

    try {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        
        if (error) {
            showAuthError(formatAuthError(error.message));
        } else {
            const user = (data && data.session && data.session.user) ? data.session.user : (data ? data.user : null);
            if (user) {
                sessionStorage.setItem(HML_SESSION_ACTIVE_KEY, 'true');
                recordUserActivity();
                // Forçar ocultação do overlay de login e exibição do painel principal
                const overlay = document.getElementById('auth-overlay');
                if (overlay) overlay.style.setProperty('display', 'none', 'important');
                
                try {
                    await setupUserSession(user);
                } catch (sessionErr) {
                    console.error('Erro em setupUserSession após login:', sessionErr);
                }
            } else {
                showAuthError("E-mail ou senha incorretos.");
            }
        }
    } catch (err) {
        showAuthError(formatAuthError(err ? err.message : ''));
    } finally {
        if (btnLogin) {
            btnLogin.disabled = false;
            btnLogin.textContent = origText;
        }
    }
}

async function handleSignup() {
    hideAuthError();
    hideAuthInfo();
    
    const emailEl = document.getElementById('auth-email');
    const passEl = document.getElementById('auth-password');
    const btnSignup = document.getElementById('btn-auth-signup');
    
    const email = emailEl ? emailEl.value.trim() : '';
    const password = passEl ? passEl.value.trim() : '';
    
    if (!email || !password) {
        showAuthError("Por favor, preencha o e-mail e a senha.");
        return;
    }
    
    if (password.length < 6) {
        showAuthError("A senha deve ter pelo menos 6 caracteres.");
        return;
    }
    
    const client = getSupabase();
    if (!client) {
        showAuthError("Não foi possível conectar ao Supabase. Verifique sua conexão com a internet.");
        return;
    }

    const origText = btnSignup ? btnSignup.textContent : 'Criar nova conta';
    if (btnSignup) {
        btnSignup.disabled = true;
        btnSignup.textContent = 'Criando conta...';
    }

    try {
        const { data, error } = await client.auth.signUp({
            email,
            password,
            options: {
                data: { perfil: 'CONSULTA' }
            }
        });
        
        if (error) {
            showAuthError(formatAuthError(error.message));
        } else {
            const user = (data && data.session && data.session.user) ? data.session.user : (data ? data.user : null);
            if (user) {
                sessionStorage.setItem(HML_SESSION_ACTIVE_KEY, 'true');
                recordUserActivity();
                showAuthInfo("Conta criada e autenticada com sucesso!");
                hideAuthOverlay();
                await setupUserSession(user);
            } else if (data && data.user) {
                showAuthInfo("Conta criada com sucesso! Se a confirmação de e-mail estiver ativa no seu Supabase, ative sua conta pelo link enviado.");
            } else {
                showAuthInfo("Cadastro realizado com sucesso.");
            }
        }
    } catch (err) {
        showAuthError(formatAuthError(err ? err.message : ''));
    } finally {
        if (btnSignup) {
            btnSignup.disabled = false;
            btnSignup.textContent = origText;
        }
    }
}

async function handleLogout(isAutoTimeout = false) {
    unsubscribeRealtime();
    window._sessionBootstrapped = false;
    _sessionBootstrapping = false;
    currentModule = null;
    sessionStorage.removeItem(HML_SESSION_ACTIVE_KEY);
    localStorage.removeItem(HML_ACTIVITY_STORAGE_KEY);
    const client = getSupabase();
    if (client) {
        try {
            await client.auth.signOut();
        } catch (e) {
            console.error('Erro no logout:', e);
        }
    }
    window._authUserId = null;
    showAuthOverlay();
    if (isAutoTimeout) {
        showAuthInfo('Sua sessão expirou após 30 minutos de inatividade. Por favor, faça login novamente.');
    }
}

function showAuthError(msg) {
    const errorMsg = document.getElementById('auth-error-msg');
    if (errorMsg) {
        errorMsg.textContent = String(msg);
        errorMsg.style.display = 'block';
    }
}

function hideAuthError() {
    const errorMsg = document.getElementById('auth-error-msg');
    if (errorMsg) {
        errorMsg.style.display = 'none';
    }
}

function showAuthInfo(msg) {
    const infoMsg = document.getElementById('auth-info-msg');
    if (infoMsg) {
        infoMsg.textContent = String(msg);
        infoMsg.style.display = 'block';
    }
}

function hideAuthInfo() {
    const infoMsg = document.getElementById('auth-info-msg');
    if (infoMsg) {
        infoMsg.style.display = 'none';
    }
}

// ----------------------------------------------------
// GERENCIAMENTO DE MODO DE AUTENTICAÇÃO E SENHA
// ----------------------------------------------------
function setAuthViewMode(mode) {
    hideAuthError();
    hideAuthInfo();
    
    const loginBox = document.getElementById('auth-login-container');
    const forgotBox = document.getElementById('auth-forgot-container');
    const resetBox = document.getElementById('auth-reset-container');
    const titleEl = document.getElementById('auth-main-title');
    const subtitleEl = document.getElementById('auth-main-subtitle');

    if (loginBox) loginBox.style.display = mode === 'login' ? 'flex' : 'none';
    if (forgotBox) forgotBox.style.display = mode === 'forgot' ? 'flex' : 'none';
    if (resetBox) resetBox.style.display = mode === 'reset' ? 'flex' : 'none';

    if (mode === 'forgot') {
        if (titleEl) titleEl.textContent = 'Recuperar Senha';
        if (subtitleEl) subtitleEl.textContent = 'Enviaremos um link para seu e-mail';
        const loginEmail = document.getElementById('auth-email');
        const forgotEmail = document.getElementById('auth-forgot-email');
        if (loginEmail && forgotEmail && loginEmail.value.trim()) {
            forgotEmail.value = loginEmail.value.trim();
        }
        if (forgotEmail) setTimeout(() => forgotEmail.focus(), 150);
    } else if (mode === 'reset') {
        if (titleEl) titleEl.textContent = 'Nova Senha';
        if (subtitleEl) subtitleEl.textContent = 'Defina sua nova senha de acesso';
        const resetPass = document.getElementById('auth-reset-password');
        if (resetPass) setTimeout(() => resetPass.focus(), 150);
    } else {
        if (titleEl) titleEl.textContent = 'EmanaPay';
        if (subtitleEl) subtitleEl.textContent = 'Controle de Eficiência Operacional';
    }
}

async function handleSendPasswordRecovery() {
    hideAuthError();
    hideAuthInfo();
    
    const emailEl = document.getElementById('auth-forgot-email');
    const email = emailEl ? emailEl.value.trim() : '';
    const btn = document.getElementById('btn-auth-send-recovery');
    
    if (!email) {
        showAuthError('Por favor, informe seu e-mail cadastrado.');
        return;
    }
    
    const client = getSupabase();
    if (!client) {
        showAuthError('Erro: Supabase não conectado.');
        return;
    }
    
    const origText = btn ? btn.innerHTML : 'Enviar Link de Recuperação';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="margin-right: 0.4rem;"></i> Enviando...';
    }
    
    try {
        const redirectUrl = window.location.href.split('#')[0];
        const { error } = await client.auth.resetPasswordForEmail(email, {
            redirectTo: redirectUrl
        });
        
        if (error) {
            showAuthError(formatAuthError(error.message));
        } else {
            showAuthInfo('Link de recuperação enviado com sucesso! Verifique sua caixa de entrada e pasta de spam.');
            if (emailEl) emailEl.value = '';
        }
    } catch (err) {
        showAuthError(formatAuthError(err ? err.message : ''));
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origText;
        }
    }
}

async function handleSaveResetPassword() {
    hideAuthError();
    hideAuthInfo();
    
    const passEl = document.getElementById('auth-reset-password');
    const confirmEl = document.getElementById('auth-reset-confirm');
    const pass = passEl ? passEl.value.trim() : '';
    const confirm = confirmEl ? confirmEl.value.trim() : '';
    const btn = document.getElementById('btn-auth-save-reset');
    
    if (!pass || !confirm) {
        showAuthError('Por favor, preencha e confirme sua nova senha.');
        return;
    }
    
    if (pass.length < 6) {
        showAuthError('A senha deve ter pelo menos 6 caracteres.');
        return;
    }
    
    if (pass !== confirm) {
        showAuthError('As senhas digitadas não coincidem.');
        return;
    }
    
    const client = getSupabase();
    if (!client) {
        showAuthError('Erro: Supabase não conectado.');
        return;
    }
    
    const origText = btn ? btn.innerHTML : 'Salvar e Entrar no Painel';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="margin-right: 0.4rem;"></i> Salvando...';
    }
    
    try {
        const { data, error } = await client.auth.updateUser({ password: pass });
        
        if (error) {
            showAuthError(formatAuthError(error.message));
        } else {
            showToast('Nova senha salva com sucesso!', 'success', 5000);
            if (window.history && window.history.replaceState) {
                window.history.replaceState(null, null, window.location.pathname);
            }
            const user = (data && data.user) ? data.user : null;
            if (user) {
                sessionStorage.setItem(HML_SESSION_ACTIVE_KEY, 'true');
                recordUserActivity();
                hideAuthOverlay();
                await setupUserSession(user);
            } else {
                setAuthViewMode('login');
                showAuthInfo('Senha atualizada com sucesso! Faça login com a nova senha.');
            }
        }
    } catch (err) {
        showAuthError(formatAuthError(err ? err.message : ''));
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origText;
        }
    }
}

// MODAL ALTERAR SENHA (USUÁRIO JÁ CONECTADO)
function openChangePasswordModal() {
    const modal = document.getElementById('modal-change-password');
    const newPass = document.getElementById('input-modal-new-pass');
    const confirmPass = document.getElementById('input-modal-confirm-pass');
    if (newPass) newPass.value = '';
    if (confirmPass) confirmPass.value = '';
    if (modal) modal.style.display = 'flex';
    if (newPass) setTimeout(() => newPass.focus(), 150);
}

function closeChangePasswordModal() {
    const modal = document.getElementById('modal-change-password');
    if (modal) modal.style.display = 'none';
}

async function handleSaveModalPassword() {
    const newPassEl = document.getElementById('input-modal-new-pass');
    const confirmPassEl = document.getElementById('input-modal-confirm-pass');
    const newPass = newPassEl ? newPassEl.value.trim() : '';
    const confirmPass = confirmPassEl ? confirmPassEl.value.trim() : '';
    const btn = document.getElementById('btn-save-modal-pass');
    
    if (!newPass || !confirmPass) {
        alert('Por favor, preencha os dois campos de senha.');
        return;
    }
    
    if (newPass.length < 6) {
        alert('A senha deve ter pelo menos 6 caracteres.');
        return;
    }
    
    if (newPass !== confirmPass) {
        alert('As senhas digitadas não coincidem.');
        return;
    }
    
    const client = getSupabase();
    if (!client) {
        alert('Erro: Supabase não conectado.');
        return;
    }
    
    const origText = btn ? btn.textContent : 'Salvar Nova Senha';
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Salvando...';
    }
    
    try {
        const { error } = await client.auth.updateUser({ password: newPass });
        if (error) {
            alert('Erro ao atualizar senha: ' + error.message);
        } else {
            closeChangePasswordModal();
            showToast('Senha atualizada com sucesso!', 'success', 5000);
            alert('Sucesso! Sua nova senha foi cadastrada.');
        }
    } catch (err) {
        alert('Erro ao atualizar senha: ' + (err.message || err));
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = origText;
        }
    }
}

function showAuthOverlay() {
    const overlay = document.getElementById('auth-overlay');
    if (overlay) {
        overlay.style.setProperty('display', 'flex', 'important');
        overlay.style.setProperty('opacity', '1', 'important');
        overlay.style.setProperty('pointer-events', 'auto', 'important');
        overlay.style.setProperty('visibility', 'visible', 'important');
    }
    setAuthViewMode('login');
    hideAuthError();
    hideAuthInfo();
    const emailEl = document.getElementById('auth-email');
    if (emailEl) setTimeout(() => emailEl.focus(), 150);
}

function hideAuthOverlay() {
    const overlay = document.getElementById('auth-overlay');
    if (overlay) {
        overlay.style.setProperty('display', 'none', 'important');
        overlay.style.setProperty('opacity', '0', 'important');
        overlay.style.setProperty('pointer-events', 'none', 'important');
        overlay.style.setProperty('visibility', 'hidden', 'important');
    }
}

let _sessionBootstrapping = false;
window._sessionBootstrapped = false;

async function setupUserSession(user) {
    if (!user) {
        showAuthOverlay();
        return;
    }
    
    // Se a sessão já foi inicializada (ou está inicializando) para este usuário, evitar reexecução
    if ((window._sessionBootstrapped || _sessionBootstrapping) && window._authUserId === user.id) {
        recordUserActivity();
        return;
    }
    _sessionBootstrapping = true;
    
    // Forçar ocultação do overlay de login
    const overlay = document.getElementById('auth-overlay');
    if (overlay) overlay.style.setProperty('display', 'none', 'important');

    try {
        window._authUserId = user.id;
        recordUserActivity();
        
        const userMetadata = user.user_metadata || {};
        currentUser.email = user.email || '';
        currentUser.nome  = userMetadata.nome || (user.email ? user.email.split('@')[0] : 'Usuário');
        
        // Definir perfil padrão CONSULTA antes de qualquer tentativa
        currentUser.perfil = 'CONSULTA';
        
        const client = getSupabase();
        if (client) {
            try {
                const { data: profile } = await client
                    .from('profiles')
                    .select('perfil, nome')
                    .eq('id', user.id)
                    .maybeSingle();
                if (profile && profile.perfil) {
                    currentUser.perfil = profile.perfil;
                    currentUser.nome   = profile.nome || currentUser.nome;
                } else if (userMetadata.perfil) {
                    currentUser.perfil = userMetadata.perfil;
                }
            } catch (profileErr) {
                console.warn('Aviso ao buscar perfil, usando CONSULTA como fallback:', profileErr);
                if (userMetadata.perfil) currentUser.perfil = userMetadata.perfil;
            }
        } else if (userMetadata.perfil) {
            currentUser.perfil = userMetadata.perfil;
        }

        try {
            const loaded = await loadStateFromSupabase();
            if (!loaded) {
                await saveStateToSupabase();
            }
        } catch (e) {
            console.warn('Aviso ao carregar estado do Supabase:', e);
        }

        try {
            subscribeRealtime();
        } catch (e) {
            console.warn('Aviso ao iniciar Realtime:', e);
        }

        refreshCurrentUserAssignedTeam();
        refreshAllViews();
        aplicarPerfilDeAcesso();
        
        const hashView = (window.location.hash || '').replace('#/', '').trim();
        const targetView = (hashView && VIEW_META[hashView]) ? hashView : 'dashboard';
        switchToView(targetView);

        window._sessionBootstrapped = true;
        _sessionBootstrapping = false;

        // Se o usuário ainda não escolheu um módulo nesta sessão, exibir o seletor
        if (!currentModule) {
            showModuleSelector();
        } else {
            applyModuleVisibility();
        }
    } catch (err) {
        _sessionBootstrapping = false;
        alert('[DIAGNÓSTICO] Erro em setupUserSession: ' + (err.message || err));
        console.error('Erro em setupUserSession:', err);
    }
}

// INITIALIZATION
document.addEventListener('DOMContentLoaded', async () => {
    // Self-healing: limpar qualquer token ou cache corrompido do localStorage
    try {
        const rawKeys = Object.keys(localStorage);
        for (const k of rawKeys) {
            const v = localStorage.getItem(k);
            if (v && typeof v === 'string') {
                if (v.trim().startsWith(':') || v.includes('SyntaxError') || v === 'undefined') {
                    console.warn('[SelfHealing] Removendo chave corrompida do localStorage:', k);
                    localStorage.removeItem(k);
                }
            }
        }
    } catch (_) {}

    // Bind Auth buttons & Enter key FIRST to prevent silent failures if other init steps crash
    const btnLogin = document.getElementById('btn-auth-login');
    const btnSignup = document.getElementById('btn-auth-signup');
    const btnLogout = document.getElementById('btn-logout');

    if (btnLogin) btnLogin.addEventListener('click', handleLogin);
    if (btnSignup) btnSignup.addEventListener('click', handleSignup);
    if (btnLogout) btnLogout.addEventListener('click', () => handleLogout(false));

    // Sync Country Selector & i18n
    const savedCountry = localStorage.getItem('painel_ops_current_country');
    if (savedCountry && COUNTRY_CONFIG[savedCountry]) {
        currentCountry = savedCountry;
    }
    const flagEl = document.getElementById('country-flag-icon');
    const labelEl = document.getElementById('country-name-label');
    if (flagEl && COUNTRY_CONFIG[currentCountry]) flagEl.textContent = COUNTRY_CONFIG[currentCountry].flag;
    if (labelEl && COUNTRY_CONFIG[currentCountry]) labelEl.textContent = COUNTRY_CONFIG[currentCountry].name;
    document.querySelectorAll('.country-dropdown-option').forEach(opt => {
        const c = opt.getAttribute('data-country');
        const check = opt.querySelector('.country-opt-check');
        if (c === currentCountry) {
            opt.classList.add('active');
            if (check) check.style.display = 'inline-block';
        } else {
            opt.classList.remove('active');
            if (check) check.style.display = 'none';
        }
    });
    applyI18n(COUNTRY_CONFIG[currentCountry]?.locale || 'pt-BR');

    loadState();
    setupEventListeners();
    
    const authEmailEl = document.getElementById('auth-email');
    const authPassEl = document.getElementById('auth-password');
    [authEmailEl, authPassEl].forEach(input => {
        if (input) {
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLogin();
                }
            });
        }
    });

    const forgotEmailEl = document.getElementById('auth-forgot-email');
    if (forgotEmailEl) {
        forgotEmailEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleSendPasswordRecovery();
            }
        });
    }

    const resetPassEl = document.getElementById('auth-reset-password');
    const resetConfirmEl = document.getElementById('auth-reset-confirm');
    [resetPassEl, resetConfirmEl].forEach(input => {
        if (input) {
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveResetPassword();
                }
            });
        }
    });

    // Check existing Supabase session using getSupabase() helper with sessionStorage and 30-min inactivity check
    const client = getSupabase();
    if (client) {
        // Verificar se abriu através de link de recuperação de senha
        const isRecoveryHash = window.location.hash && (window.location.hash.includes('type=recovery') || window.location.hash.includes('type=invite'));
        
        try {
            if (isRecoveryHash) {
                console.log('[Auth] Link de recuperação de senha detectado via URL Hash.');
                showAuthOverlay();
                setAuthViewMode('reset');
            } else {
                // Em recarregamento/atualização (F5) ou nova abertura: sempre exigir login
                console.log('[Auth Init] Atualização de página ou nova abertura: exibindo tela de login obrigatória.');
                sessionStorage.removeItem(HML_SESSION_ACTIVE_KEY);
                localStorage.removeItem(HML_ACTIVITY_STORAGE_KEY);
                window._authUserId = null;
                window._sessionBootstrapped = false;
                _sessionBootstrapping = false;
                currentModule = null;
                try { await client.auth.signOut(); } catch (_) {}
                showAuthOverlay();
            }
        } catch (sessionErr) {
            console.error('Erro ao inicializar autenticação:', sessionErr);
            sessionStorage.removeItem(HML_SESSION_ACTIVE_KEY);
            window._sessionBootstrapped = false;
            _sessionBootstrapping = false;
            currentModule = null;
            showAuthOverlay();
        }

        try {
            client.auth.onAuthStateChange(async (event, session) => {
                if (event === 'PASSWORD_RECOVERY') {
                    console.log('[Auth] Evento PASSWORD_RECOVERY recebido.');
                    showAuthOverlay();
                    setAuthViewMode('reset');
                } else if (event === 'SIGNED_IN' && session && session.user) {
                    if (window.location.hash && window.location.hash.includes('type=recovery')) {
                        showAuthOverlay();
                        setAuthViewMode('reset');
                    } else {
                        const hasActiveSession = sessionStorage.getItem(HML_SESSION_ACTIVE_KEY) === 'true';
                        if (hasActiveSession) {
                            recordUserActivity();
                            if ((!window._sessionBootstrapped && !_sessionBootstrapping) || window._authUserId !== session.user.id) {
                                await setupUserSession(session.user);
                            }
                        } else {
                            showAuthOverlay();
                        }
                    }
                } else if (event === 'SIGNED_OUT') {
                    window._sessionBootstrapped = false;
                    _sessionBootstrapping = false;
                    currentModule = null;
                    sessionStorage.removeItem(HML_SESSION_ACTIVE_KEY);
                    showAuthOverlay();
                }
            });
        } catch (authListenerErr) {
            console.error('Erro ao registrar listener de mudanças de autenticação:', authListenerErr);
        }
    } else {
        showAuthOverlay();
    }
    
    renderAreaFilterOptions();
    renderResponsavelFilterOptions();
    
    const hashView = (window.location.hash || '').replace('#/', '').trim();
    const targetView = (hashView && VIEW_META[hashView]) ? hashView : 'dashboard';
    switchToView(targetView);
});

// TOAST NOTIFICATION SYSTEM
function showToast(message, type = 'info', duration = 5000) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.style.cssText = `
        pointer-events: auto;
        padding: 0.75rem 1rem;
        border-radius: 8px;
        font-size: 0.85rem;
        color: #fff;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        display: flex;
        align-items: center;
        gap: 0.6rem;
        transition: opacity 0.3s ease-out, transform 0.3s ease-out;
        background: ${type === 'error' ? 'rgba(239, 68, 68, 0.95)' : type === 'warning' ? 'rgba(245, 158, 11, 0.95)' : type === 'success' ? 'rgba(16, 185, 129, 0.95)' : 'rgba(59, 130, 246, 0.95)'};
        backdrop-filter: blur(8px);
    `;

    const icon = type === 'error' ? 'fa-circle-xmark' : type === 'warning' ? 'fa-triangle-exclamation' : type === 'success' ? 'fa-circle-check' : 'fa-circle-info';
    toast.innerHTML = `<i class="fa-solid ${icon}" style="font-size: 1rem;"></i> <span>${escapeHtml(message)}</span>`;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// REALTIME STATUS UI INDICATOR
function updateRealtimeStatusUI(status, customMessage) {
    const badge = document.getElementById('realtime-status-badge');
    if (!badge) return;

    const dot = badge.querySelector('.status-dot');
    const text = badge.querySelector('.status-text');

    if (status === 'SUBSCRIBED') {
        if (dot) dot.style.background = '#10b981'; // Green
        if (text) text.textContent = 'Sincronizado';
        badge.title = 'Realtime ativo: Qualquer alteração será sincronizada com todos os usuários.';
    } else if (status === 'CONNECTING') {
        if (dot) dot.style.background = '#eab308'; // Yellow
        if (text) text.textContent = 'Conectando...';
        badge.title = 'Conectando ao canal de tempo real...';
    } else if (status === 'ERROR' || status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        if (dot) dot.style.background = '#ef4444'; // Red
        if (text) text.textContent = customMessage || 'Offline (Local)';
        badge.title = 'Sem sincronização remota em tempo real. Verifique se a tabela board_state existe no Supabase.';
    }
}

// REFRESH ALL UI VIEWS
function refreshAllViews() {
    renderCadastrosView();
    renderTable();
    renderBalancingTable();
    renderReviewTable();
    renderAreaFilterOptions();
    renderResponsavelFilterOptions();
    aplicarPerfilDeAcesso();
}

// REALTIME SUBSCRIPTION HELPERS
let _lastSelfSaveTime = 0;
let _lastRealtimeToastTime = 0;

function subscribeRealtime() {
    const client = getSupabase();
    if (!client || !window._authUserId) return;

    try {
        client.removeAllChannels();
    } catch (_) {}
    realtimeChannel = null;

    updateRealtimeStatusUI('CONNECTING');

    const targetId = COUNTRY_CONFIG[currentCountry]?.boardStateId || 'hml_default';
    const targetChannel = COUNTRY_CONFIG[currentCountry]?.realtimeChannel || 'board-changes-hml';

    realtimeChannel = client
        .channel(targetChannel)
        .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'board_state',
            filter: `id=eq.${targetId}`
        }, (payload) => {
            console.log(`[Realtime HML ${currentCountry}] Evento recebido via WebSocket:`, payload.eventType, payload);
            
            const payloadData = payload.new || payload.record;
            if (payloadData && payloadData.data) {
                const myUserId = window._authUserId;
                
                // 1. Ignore updates saved by current user ID
                if (payloadData.updated_by && myUserId && payloadData.updated_by === myUserId) {
                    return;
                }
                
                // 2. Ignore self-echoes that arrive within 3 seconds of a local save
                if (Date.now() - _lastSelfSaveTime < 3000) {
                    return;
                }
                
                state = payloadData.data;
                applyStateMigrations();
                const storageKey = COUNTRY_CONFIG[currentCountry]?.storageKey || 'capacity_fte_hub_state_BR';
                localStorage.setItem(storageKey, JSON.stringify(state));
                if (currentCountry === 'BR') {
                    localStorage.setItem('capacity_fte_hub_state', JSON.stringify(state));
                }
                refreshAllViews();

                // 3. Debounce toast popups so multiple rapid events show at most 1 clean notification
                const now = Date.now();
                if (now - _lastRealtimeToastTime > 6000) {
                    _lastRealtimeToastTime = now;
                    showToast('⚠️ O painel foi atualizado em tempo real por outro usuário!', 'info', 4000);
                }
            }
        })
        .subscribe((status, err) => {
            console.log(`[Realtime HML ${currentCountry}] Status da inscrição:`, status, err || '');
            if (status === 'SUBSCRIBED') {
                updateRealtimeStatusUI('SUBSCRIBED');
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                updateRealtimeStatusUI('ERROR', 'Erro Realtime');
                console.warn('[Realtime Info] Publicação Realtime em standby ou necessita de ativação no Supabase.');
            } else if (status === 'CLOSED') {
                updateRealtimeStatusUI('ERROR', 'Desconectado');
            }
        });
}

function unsubscribeRealtime() {
    const client = getSupabase();
    if (client) {
        try {
            client.removeAllChannels();
        } catch (_) {}
    }
    realtimeChannel = null;
    updateRealtimeStatusUI('CLOSED');
    console.log('[Realtime HML] Canal desconectado.');
}

// SUPABASE BOARD STATE PERSISTENCE
async function saveStateToSupabase() {
    const client = getSupabase();
    if (!client || !window._authUserId) return;

    _lastSelfSaveTime = Date.now();

    try {
        const myUserId = window._authUserId;
        const targetId = COUNTRY_CONFIG[currentCountry]?.boardStateId || 'hml_default';

        const { error } = await client
            .from('board_state')
            .upsert({
                id: targetId,
                data: state,
                updated_by: myUserId || null,
                updated_at: new Date().toISOString()
            });

        if (error) {
            console.error('[Supabase Save Error]', error);
            if (error.code === '42P01' || error.message?.includes('board_state')) {
                showToast('Erro Supabase: Tabela "board_state" não encontrada. Execute o SQL de configuração no Supabase.', 'error', 10000);
            } else if (error.code === '42501' || error.message?.includes('row-level security') || error.code === '401' || error.status === 401) {
                console.warn('[Supabase Save Auth/RLS]', error.message);
            } else {
                showToast(`Erro ao salvar no Supabase: ${error.message}`, 'error', 5000);
            }
            updateRealtimeStatusUI('ERROR', 'Erro ao Salvar');
        } else {
            updateRealtimeStatusUI('SUBSCRIBED');
        }
    } catch (err) {
        console.error('[Supabase Save Exception]', err);
        showToast('Falha na conexão ao salvar no Supabase.', 'warning');
        updateRealtimeStatusUI('ERROR', 'Erro Conexão');
    }
}

async function forceResetGlobalState() {
    if (!verificarPermissao('ADMIN')) {
        alert('Acesso negado: Perfil ADMIN necessário para publicar a base global.');
        return;
    }

    if (!confirm('Deseja realmente definir e publicar a sua visão atual como a base oficial para TODOS os usuários nesta região? Isso sincronizará a tela de todos imediatamente.')) {
        return;
    }

    const client = getSupabase();
    if (!client) return;

    try {
        const targetId = COUNTRY_CONFIG[currentCountry]?.boardStateId || 'hml_default';
        const { data: { user } } = await client.auth.getUser();
        const { error } = await client
            .from('board_state')
            .upsert({
                id: targetId,
                data: state,
                updated_by: user ? user.id : null,
                updated_at: new Date().toISOString()
            });

        if (error) {
            showToast(`Erro ao publicar base no Supabase: ${error.message}`, 'error', 8000);
        } else {
            showToast('✅ Sua visão atual foi publicada com sucesso como a base global para todos!', 'success', 6000);
            updateRealtimeStatusUI('SUBSCRIBED');
        }
    } catch (err) {
        console.error('[Supabase Force Reset Error]', err);
        showToast('Erro de conexão ao publicar a base.', 'error');
    }
}

async function loadStateFromSupabase() {
    const client = getSupabase();
    if (!client) return false;

    try {
        const targetId = COUNTRY_CONFIG[currentCountry]?.boardStateId || 'hml_default';
        const { data, error } = await client
            .from('board_state')
            .select('data, updated_at')
            .eq('id', targetId)
            .maybeSingle();

        if (error) {
            console.error('[Supabase Load Error]', error);
            if (error.code === '42P01' || error.message?.includes('board_state')) {
                showToast('Aviso: Tabela "board_state" não foi criada no Supabase ainda.', 'warning', 8000);
            } else {
                showToast(`Aviso ao carregar do Supabase: ${error.message}`, 'warning', 5000);
            }
            return false;
        }

        if (!data || !data.data) {
            console.log(`[Supabase Load ${currentCountry}] Nenhum registro existente na tabela board_state.`);
            return false;
        }

        state = data.data;
        applyStateMigrations();
        const storageKey = COUNTRY_CONFIG[currentCountry]?.storageKey || 'capacity_fte_hub_state_BR';
        localStorage.setItem(storageKey, JSON.stringify(state));
        if (currentCountry === 'BR') {
            localStorage.setItem('capacity_fte_hub_state', JSON.stringify(state));
        }
        console.log(`[Supabase Load ${currentCountry}] Estado compartilhado carregado com sucesso!`);
        return true;
    } catch (err) {
        console.error('[Supabase Load Exception]', err);
        return false;
    }
}

// IMPORTAR BASE DE DADOS COMPLETA DE PRODUÇÃO (PRD) PARA HOMOLOGAÇÃO (HML)
async function importPrdDataToHml() {
    if (!verificarPermissao('OPERADOR')) {
        alert('Acesso negado: Perfil OPERADOR ou ADMIN necessário.');
        return;
    }
    
    const client = getSupabase();
    if (!client) {
        alert('Erro: Supabase não conectado.');
        return;
    }
    
    const confirmMsg = 'Deseja realmente importar todas as informações de PRODUÇÃO (PRD) para este ambiente de HOMOLOGAÇÃO (HML)?\n\n' +
                       '⚠️ Todos os processos, responsáveis e equipes de HML serão substituídos pelo cenário atual de Produção para que você possa executar testes com dados reais.';
    
    if (!confirm(confirmMsg)) {
        return;
    }
    
    try {
        showToast('Buscando dados atuais de Produção (PRD)...', 'info', 4000);
        
        const prdId = currentCountry === 'HISPANA' ? 'hispana' : 'default';
        const { data, error } = await client
            .from('board_state')
            .select('data')
            .eq('id', prdId)
            .maybeSingle();
            
        if (error) {
            console.error('[Import PRD Error]', error);
            alert('Erro ao buscar dados de Produção no Supabase: ' + error.message);
            return;
        }
        
        if (!data || !data.data) {
            alert('Nenhum dado encontrado no banco de Produção (PRD) para esta região.');
            return;
        }
        
        // Clona e migra estado de Produção
        state = JSON.parse(JSON.stringify(data.data));
        applyStateMigrations();
        
        // Salva diretamente em HML
        saveState();
        
        refreshCurrentUserAssignedTeam();
        aplicarPerfilDeAcesso();
        renderAreaFilterOptions();
        renderResponsavelFilterOptions();
        renderCadastrosView();
        renderTable();
        renderBalancingTable();
        renderReviewTable();
        renderAutomationsView();
        
        showToast('Cenário de Produção (PRD) importado com sucesso para HML!', 'success', 6000);
        alert('Sucesso! O cenário de Produção (PRD) foi copiado integralmente para este ambiente de Homologação (HML).');
        
    } catch (err) {
        console.error('[Import PRD Exception]', err);
        alert('Erro inesperado ao importar dados de Produção: ' + err.message);
    }
}

function isRpaActivity(proc) {
    if (!proc) return false;
    if (currentCountry === 'HISPANA') return false;
    return proc.isRpa === true || proc.isRpa === 'true' || proc.isRpa === 1;
}

function isRpaResponsavel(name) {
    const s = (name || '').toLowerCase();
    return s.includes('rpa') || s.includes('robô') || s.includes('robo') || s.includes('bot') || s.includes('automação') || s.includes('automacao');
}

// MULTI-RESPONSÁVEL HELPER FUNCTIONS
function getProcessResponsaveis(proc) {
    if (!proc) return [];
    if (Array.isArray(proc.responsaveis) && proc.responsaveis.length > 0) {
        return proc.responsaveis;
    }
    if (typeof proc.responsavel === 'string' && proc.responsavel.trim()) {
        return proc.responsavel.split(',').map(s => s.trim()).filter(Boolean);
    }
    return [];
}

function setProcessResponsaveis(proc, respsArray) {
    const cleanArray = [...new Set((respsArray || []).map(s => String(s).trim()).filter(Boolean))];
    proc.responsaveis = cleanArray;
    proc.responsavel = cleanArray.join(', ');
}

function matchesRespFilter(proc, filterVal) {
    if (!filterVal || filterVal === 'all') return true;
    const resps = getProcessResponsaveis(proc);
    if (resps.length === 0) return filterVal === 'Sem Responsável';
    return resps.includes(filterVal);
}

// STATE MIGRATIONS HELPER
function applyStateMigrations() {
    if (!state.params) {
        state.params = {
            horasDia: 8.0,
            absenteismo: 20,
            diasUteis: 21,
            teamSize: 5.0
        };
    }
    if (!state.areaAllocations) state.areaAllocations = {};
    if (state.processes && Array.isArray(state.processes)) {
        state.processes.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));
    }
    if (!state.processes) {
        state.processes = currentCountry === 'HISPANA'
            ? JSON.parse(JSON.stringify(EXAMPLE_PROCESSES_HISPANA))
            : JSON.parse(JSON.stringify(EXAMPLE_PROCESSES));
    }

    const exampleList = currentCountry === 'HISPANA' ? EXAMPLE_PROCESSES_HISPANA : EXAMPLE_PROCESSES;
    state.processes.forEach(p => {
        const match = exampleList.find(ep => ep.name === p.name);
        if (match && (!p.area || p.area.trim() === '')) p.area = match.area;
        if (p.backlogVolume === undefined) p.backlogVolume = '';
        if (p.allocatedResource === undefined) p.allocatedResource = '';
        if (p.reviewStatus === undefined) p.reviewStatus = 'Manter';
        if (p.responsavel === undefined) p.responsavel = '';
        if (p.produto === undefined) p.produto = '';
        if (p.isRpa === undefined) p.isRpa = isRpaResponsavel(p.responsavel);
        if (!p.responsaveis || !Array.isArray(p.responsaveis)) {
            setProcessResponsaveis(p, getProcessResponsaveis(p));
        }
    });
    if (state.history === undefined) state.history = [];
    if (state.teams === undefined) {
        if (currentCountry === 'HISPANA') {
            state.teams = [...DEFAULT_TEAMS_HISPANA];
        } else {
            if (state.customAreas && state.customAreas.length > 0) {
                state.teams = ['Backoffice', 'Governança', 'Seguros/N2', 'Eficiência Operacional', ...state.customAreas];
            } else {
                state.teams = ['Backoffice', 'Governança', 'Seguros/N2', 'Eficiência Operacional'];
            }
        }
    }
    if (!state.teamHierarchy) state.teamHierarchy = {};
    
    const defaultRelations = currentCountry === 'HISPANA' ? DEFAULT_TEAM_HIERARCHY_HISPANA : {
        'Backoffice': { gerencia: 'Conciliação', diretoria: 'Operações' },
        'Governança': { gerencia: 'Suporte Operacional', diretoria: 'Operações' },
        'Seguros/N2': { gerencia: 'Atendimento', diretoria: 'Operações' },
        'Eficiência Operacional': { gerencia: 'Suporte Operacional', diretoria: 'Operações' }
    };
    
    state.teams.forEach(team => {
        if (!state.teamHierarchy[team]) {
            state.teamHierarchy[team] = defaultRelations[team] || { gerencia: currentCountry === 'HISPANA' ? 'Operaciones Generales' : 'Suporte Operacional', diretoria: currentCountry === 'HISPANA' ? 'Operaciones Hispana' : 'Operações', coordenador: '', coordenadorEmail: '' };
        }
        if (state.teamHierarchy[team].coordenador === undefined) {
            state.teamHierarchy[team].coordenador = '';
        }
        if (state.teamHierarchy[team].coordenadorEmail === undefined) {
            state.teamHierarchy[team].coordenadorEmail = '';
        }
    });

    if (!state.responsaveis) {
        if (currentCountry === 'HISPANA') {
            state.responsaveis = JSON.parse(JSON.stringify(DEFAULT_RESPONSAVEIS_HISPANA));
        } else {
            const uniqueResps = [...new Set(state.processes.map(p => p.responsavel || '').filter(r => r.trim() !== ''))].sort();
            state.responsaveis = uniqueResps.map(r => {
                const procWithResp = state.processes.find(p => p.responsavel === r);
                const inheritedArea = procWithResp ? procWithResp.area : '';
                return { name: r, area: inheritedArea, horasDia: null, absenteismo: null, diasUteis: null };
            });
        }
    } else if (Array.isArray(state.responsaveis) && state.responsaveis.length > 0 && typeof state.responsaveis[0] === 'string') {
        state.responsaveis = state.responsaveis.map(r => {
            const procWithResp = state.processes.find(p => p.responsavel === r);
            const inheritedArea = procWithResp ? procWithResp.area : '';
            return { name: r, area: inheritedArea, horasDia: null, absenteismo: null, diasUteis: null };
        });
    } else if (Array.isArray(state.responsaveis)) {
        state.responsaveis.forEach(r => {
            if (r && typeof r === 'object') {
                if (r.area === undefined) {
                    const procWithResp = state.processes.find(p => p.responsavel === r.name);
                    r.area = procWithResp ? procWithResp.area : '';
                }
                if (r.email === undefined) {
                    r.email = '';
                }
            }
        });
    } else {
        state.responsaveis = [];
    }

    // Migration for Sizing / WFM parameters
    const defaultSizingParams = {
        aumentoPctChamadas: 0,
        volumeMensalVoz: 19912,
        volAtendidas: 19215,
        tmaVoz: 480,
        slaMeta: 80,
        nsMinimo: 60,
        tmeMax: 20,
        abandonoMax: 3.5,
        dmmPercent: 5.62,
        hmmPercent: 9.7,
        shrinkageLanche: 10.5,
        shrinkageTreinamento: 4.0,
        shrinkageFeedback: 1.5,
        shrinkageNR17: 17.0,
        telasVoz: 1.0,
        eficienciaTelaAdicionalVoz: 65.0,
        ajusteVoz: 0,
        volumeMensalChat: 3000,
        volAtendidasChat: 2895,
        tmaChat: 480,
        slaMetaChat: 80,
        nsMinimoChat: 60,
        tmeMaxChat: 20,
        abandonoMaxChat: 3.5,
        telasSimultaneas: 1.0,
        telasChat: 1.0,
        eficienciaTelaAdicional: 65.0,
        turnosPorPA: 2,
        diasUteisErlang: 21,
        dmmPercentChat: 5.62,
        hmmPercentChat: 9.7,
        shrinkageLancheChat: 10.5,
        shrinkageTreinamentoChat: 4.0,
        shrinkageFeedbackChat: 1.5,
        shrinkageNR17Chat: 17.0,
        ajusteChat: 0,
        volumeMensalBO: 500,
        volAtendidasBO: 500,
        tmaBO: 600,
        diasUteis: 30,
        diasAtendimento: 30,
        cargaHorariaNominal: 380,
        nr17BoPct: 10.53,
        treinFbPct: 6.47,
        eficienciaOcupacao: 70.0,
        ajusteBo: 0,
        safetyBuffer: 0,
        volumePlanejado: 19912,
        mesReferencia: '2026-11'
    };

    if (!state.sizingParams || typeof state.sizingParams !== 'object') {
        state.sizingParams = Object.assign({}, defaultSizingParams);
    } else {
        for (const [k, v] of Object.entries(defaultSizingParams)) {
            if (state.sizingParams[k] === undefined || state.sizingParams[k] === null) {
                state.sizingParams[k] = v;
            }
        }
    }

    // Migração para Volume Atendidas editável em Voz, Chat e Backoffice
    if (!state.sizingVolAtendidasEditable_v3) {
        state.sizingVolAtendidasEditable_v3 = true;
        if (state.sizingParams) {
            if (state.sizingParams.volAtendidas === undefined || state.sizingParams.volAtendidas === null) {
                state.sizingParams.volAtendidas = 19215;
            }
            if (state.sizingParams.volAtendidasChat === undefined || state.sizingParams.volAtendidasChat === null) {
                state.sizingParams.volAtendidasChat = 2895;
            }
            if (state.sizingParams.volAtendidasBO === undefined || state.sizingParams.volAtendidasBO === null) {
                state.sizingParams.volAtendidasBO = 500;
            }
        }
    }

    // Migração v4: Garantir inclusão de Backoffice e saneamento de Chat se ainda tiver o volume de Voz
    if (!state.sizingBkoAlertsAndChatSync_v4) {
        state.sizingBkoAlertsAndChatSync_v4 = true;
        if (state.sizingParams) {
            if (state.sizingParams.volumeMensalChat === 19912 || !state.sizingParams.volumeMensalChat) {
                state.sizingParams.volumeMensalChat = 3000;
                state.sizingParams.volAtendidasChat = 2895;
            }
            if (state.sizingParams.volAtendidasBO === undefined || state.sizingParams.volAtendidasBO === null || state.sizingParams.volAtendidasBO === 19215) {
                state.sizingParams.volAtendidasBO = 500;
            }
        }
    }

    // Baseline de redimensionamento: Novembro/2026 como único mês ativo inicial, aberto para edição (sem coexistência de Dezembro)
    if (!state.sizingNov26OnlyOpen_v2) {
        state.sizingNov26OnlyOpen_v2 = true;
        state.sizingNov26OnlyOpen_v1 = true;
        state.sizingBaselineNov26 = true;
        state.sizingHistory = {};
        state.sizingConfirmedMonths = {};
        state.sizingUnlockedMonths = {};
        state.sizingCurrentMonth = '2026-11';
        if (state.sizingParams) {
            state.sizingParams.mesReferencia = '2026-11';
            state.sizingParams.volumeMensalChat = 3000;
            state.sizingParams.telasChat = 1.0;
            state.sizingParams.telasSimultaneas = 1.0;
        }
    } else {
        if (!state.sizingHistory || typeof state.sizingHistory !== 'object') {
            state.sizingHistory = {};
        }
        if (!state.sizingConfirmedMonths || typeof state.sizingConfirmedMonths !== 'object') {
            state.sizingConfirmedMonths = {};
        }
        if (!state.sizingUnlockedMonths || typeof state.sizingUnlockedMonths !== 'object') {
            state.sizingUnlockedMonths = {};
        }
        // Remove quaisquer meses legados anteriores a 2026-11
        Object.keys(state.sizingHistory).forEach(k => {
            if (k < '2026-11') delete state.sizingHistory[k];
        });
        Object.keys(state.sizingConfirmedMonths).forEach(k => {
            if (k < '2026-11') delete state.sizingConfirmedMonths[k];
        });
        Object.keys(state.sizingUnlockedMonths).forEach(k => {
            if (k < '2026-11') delete state.sizingUnlockedMonths[k];
        });
        if (!state.sizingCurrentMonth || state.sizingCurrentMonth < '2026-11' || !/^\d{4}-\d{2}$/.test(state.sizingCurrentMonth)) {
            state.sizingCurrentMonth = '2026-11';
            if (state.sizingParams) state.sizingParams.mesReferencia = '2026-11';
        }
    }
}

// LOAD STATE FROM LOCALSTORAGE WITH AREA & BACKLOG MIGRATION
function loadState() {
    const storageKey = COUNTRY_CONFIG[currentCountry]?.storageKey || 'capacity_fte_hub_state_BR';
    const saved = localStorage.getItem(storageKey) || (currentCountry === 'BR' ? localStorage.getItem('capacity_fte_hub_state') : null);
    let useDefaults = false;
    
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (!parsed || typeof parsed !== 'object' || !parsed.processes || !Array.isArray(parsed.processes) || !parsed.params) {
                useDefaults = true;
            } else {
                state = parsed;
                applyStateMigrations();
                saveState();
            }
        } catch (e) {
            console.error("Erro ao carregar dados do LocalStorage. Utilizando padrões.", e);
            useDefaults = true;
        }
    } else {
        useDefaults = true;
    }

    if (useDefaults) {
        if (currentCountry === 'HISPANA') {
            state.processes = JSON.parse(JSON.stringify(EXAMPLE_PROCESSES_HISPANA));
            state.customAreas = [];
            state.areaAllocations = {};
            state.teams = [...DEFAULT_TEAMS_HISPANA];
            state.teamHierarchy = JSON.parse(JSON.stringify(DEFAULT_TEAM_HIERARCHY_HISPANA));
            state.responsaveis = JSON.parse(JSON.stringify(DEFAULT_RESPONSAVEIS_HISPANA));
            state.history = [];
            state.params = {
                horasDia: 8.0,
                absenteismo: 20,
                diasUteis: 21,
                teamSize: 5.0
            };
        } else {
            state.processes = JSON.parse(JSON.stringify(EXAMPLE_PROCESSES));
            state.customAreas = [];
            state.areaAllocations = {};
            state.teams = ['Backoffice', 'Governança', 'Seguros/N2', 'Eficiência Operacional'];
            const uniqueResps = [...new Set(state.processes.map(p => p.responsavel || '').filter(r => r.trim() !== ''))].sort();
            state.responsaveis = uniqueResps.map(r => {
                const procWithResp = state.processes.find(p => p.responsavel === r);
                const inheritedArea = procWithResp ? procWithResp.area : '';
                return { name: r, area: inheritedArea, horasDia: null, absenteismo: null, diasUteis: null };
            });
            state.history = [];
            state.params = {
                horasDia: 8.0,
                absenteismo: 20,
                diasUteis: 21,
                teamSize: 5.0
            };
        }
        saveState();
    }

    // Set UI control values based on state
    const elInputHoras = document.getElementById('input-horas-dia');
    if (elInputHoras) elInputHoras.value = state.params.horasDia;
    const elInputAbs = document.getElementById('input-absenteismo');
    if (elInputAbs) elInputAbs.value = state.params.absenteismo;
    const elInputDias = document.getElementById('input-dias-uteis');
    if (elInputDias) elInputDias.value = state.params.diasUteis;

    // Load saved theme
    const theme = localStorage.getItem('theme') || 'dark-theme';
    document.body.className = theme;
}

// SAVE STATE TO LOCALSTORAGE & SUPABASE WITH DEBOUNCE
let _saveDebounceTimer = null;

function saveState() {
    const storageKey = COUNTRY_CONFIG[currentCountry]?.storageKey || 'capacity_fte_hub_state_BR';
    localStorage.setItem(storageKey, JSON.stringify(state));
    if (currentCountry === 'BR') {
        localStorage.setItem('capacity_fte_hub_state', JSON.stringify(state));
    }
    
    // Somente persiste no Supabase se houver usuário autenticado
    if (!window._authUserId) return;

    if (_saveDebounceTimer) clearTimeout(_saveDebounceTimer);
    _saveDebounceTimer = setTimeout(() => {
        saveStateToSupabase();
    }, 400);
}

// GET RESPONSIBLE SPECIFIC CAPACITY PARAMETERS WITH GLOBAL FALLBACK
function getResponsibleParams(responsavelName) {
    const globalParams = {
        horasDia: state.params.horasDia,
        absenteismo: state.params.absenteismo,
        diasUteis: state.params.diasUteis
    };
    
    if (!responsavelName) {
        return globalParams;
    }
    
    // Find responsible object
    const respObj = (state.responsaveis || []).find(r => typeof r === 'object' && r && r.name === responsavelName);
    if (!respObj) {
        return globalParams;
    }
    
    const horasDia = (respObj.horasDia !== null && respObj.horasDia !== undefined && respObj.horasDia !== '') ? parseFloat(respObj.horasDia) : globalParams.horasDia;
    const absenteismo = (respObj.absenteismo !== null && respObj.absenteismo !== undefined && respObj.absenteismo !== '') ? parseFloat(respObj.absenteismo) : globalParams.absenteismo;
    const diasUteis = (respObj.diasUteis !== null && respObj.diasUteis !== undefined && respObj.diasUteis !== '') ? parseFloat(respObj.diasUteis) : globalParams.diasUteis;
    
    return { horasDia, absenteismo, diasUteis };
}

// GLOBAL MODAL FUNCTIONS FOR NOVA EQUIPE
// Defined globally so they work with onclick= attributes in HTML

function populateTeamCoordenadorDatalist() {
    const datalist = document.getElementById('coordenadores-datalist');
    if (!datalist) return;
    const resps = (state.responsaveis || []).filter(r => r && (typeof r === 'object' ? r.name : r));
    datalist.innerHTML = resps.map(r => {
        const name = typeof r === 'object' ? r.name : r;
        const email = typeof r === 'object' ? r.email : '';
        return `<option value="${escapeHtml(name)}">${email ? `(${escapeHtml(email)})` : ''}</option>`;
    }).join('');

    const coordInput = document.getElementById('modal-input-team-coordenador');
    const coordEmailInput = document.getElementById('modal-input-team-coordenador-email');
    if (coordInput && coordEmailInput && !coordInput._boundAutofill) {
        coordInput._boundAutofill = true;
        coordInput.addEventListener('input', () => {
            const typedName = coordInput.value.trim().toLowerCase();
            const foundResp = (state.responsaveis || []).find(r => r && r.name && r.name.toLowerCase().trim() === typedName);
            if (foundResp && foundResp.email && !coordEmailInput.value) {
                coordEmailInput.value = foundResp.email;
            }
        });
    }
}

function openNewTeamModal(teamToEdit = null) {
    if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Apenas administradores podem criar ou editar equipes.'); return; }
    const modal = document.getElementById('modal-new-team');
    const nameInput = document.getElementById('modal-input-new-team');
    const coordInput = document.getElementById('modal-input-team-coordenador');
    const coordEmailInput = document.getElementById('modal-input-team-coordenador-email');
    const gerenciaSelect = document.getElementById('modal-select-team-gerencia');
    const diretoriaSelect = document.getElementById('modal-select-team-diretoria');
    const titleEl = document.getElementById('modal-new-team-title');
    const btnLabelEl = document.getElementById('btn-save-new-team-modal-label');
    const errorDiv = document.getElementById('modal-new-team-error');

    if (errorDiv) errorDiv.style.display = 'none';

    populateTeamCoordenadorDatalist();

    if (teamToEdit) {
        if (modal) modal.dataset.editTeam = teamToEdit;
        if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Editar Equipe`;
        if (btnLabelEl) btnLabelEl.textContent = 'Salvar Alterações';
        if (nameInput) nameInput.value = teamToEdit;

        const info = (state.teamHierarchy && state.teamHierarchy[teamToEdit]) || {};
        if (gerenciaSelect) gerenciaSelect.value = info.gerencia || 'Suporte Operacional';
        if (diretoriaSelect) diretoriaSelect.value = info.diretoria || 'Operações';
        if (coordInput) coordInput.value = info.coordenador || '';
        
        let coordEmail = info.coordenadorEmail || '';
        if (!coordEmail && info.coordenador) {
            const resp = (state.responsaveis || []).find(r => r && r.name && r.name.toLowerCase().trim() === info.coordenador.toLowerCase().trim());
            if (resp && resp.email) coordEmail = resp.email;
        }
        if (coordEmailInput) coordEmailInput.value = coordEmail;
    } else {
        if (modal) delete modal.dataset.editTeam;
        if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-users"></i> Nova Equipe`;
        if (btnLabelEl) btnLabelEl.textContent = 'Cadastrar Equipe';
        if (nameInput) nameInput.value = '';
        if (coordInput) coordInput.value = '';
        if (coordEmailInput) coordEmailInput.value = '';
        if (gerenciaSelect) gerenciaSelect.value = 'Suporte Operacional';
        if (diretoriaSelect) diretoriaSelect.value = 'Operações';
    }

    if (modal) modal.style.display = 'flex';
    if (nameInput) setTimeout(() => nameInput.focus(), 100);
}

function closeNewTeamModal() {
    const modal = document.getElementById('modal-new-team');
    if (modal) {
        delete modal.dataset.editTeam;
        modal.style.display = 'none';
    }
}

function saveNewTeamFromModal() {
    if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Apenas administradores podem cadastrar ou editar equipes.'); return; }
    const modal = document.getElementById('modal-new-team');
    const nameInput = document.getElementById('modal-input-new-team');
    const gerenciaSelect = document.getElementById('modal-select-team-gerencia');
    const diretoriaSelect = document.getElementById('modal-select-team-diretoria');
    const coordInput = document.getElementById('modal-input-team-coordenador');
    const coordEmailInput = document.getElementById('modal-input-team-coordenador-email');
    const errorDiv = document.getElementById('modal-new-team-error');

    const teamName = nameInput ? nameInput.value.trim() : '';
    if (!teamName) {
        if (errorDiv) { errorDiv.textContent = 'Por favor, informe o nome da equipe.'; errorDiv.style.display = 'block'; }
        if (nameInput) nameInput.focus();
        return;
    }

    const editTeamOriginalName = modal ? modal.dataset.editTeam : null;
    const isEdit = !!editTeamOriginalName;

    const existingTeams = (state.teams || []).filter(t => isEdit ? t.toLowerCase() !== editTeamOriginalName.toLowerCase() : true);
    if (existingTeams.map(t => t.toLowerCase()).includes(teamName.toLowerCase())) {
        if (errorDiv) { errorDiv.textContent = 'Esta equipe já está cadastrada.'; errorDiv.style.display = 'block'; }
        if (nameInput) nameInput.focus();
        return;
    }

    const gerencia = gerenciaSelect ? gerenciaSelect.value : 'Suporte Operacional';
    const diretoria = diretoriaSelect ? diretoriaSelect.value : 'Operações';
    const coordenador = coordInput ? coordInput.value.trim() : '';
    const coordenadorEmail = coordEmailInput ? coordEmailInput.value.trim() : '';

    if (!state.teamHierarchy) state.teamHierarchy = {};

    if (isEdit) {
        const idx = state.teams.indexOf(editTeamOriginalName);
        if (idx !== -1) {
            state.teams[idx] = teamName;
        }

        if (editTeamOriginalName !== teamName) {
            delete state.teamHierarchy[editTeamOriginalName];
            (state.processes || []).forEach(p => {
                if (p.area === editTeamOriginalName) p.area = teamName;
            });
            (state.responsaveis || []).forEach(r => {
                if (r.area === editTeamOriginalName) r.area = teamName;
            });
        }

        state.teamHierarchy[teamName] = { gerencia, diretoria, coordenador, coordenadorEmail };
    } else {
        state.teams.push(teamName);
        state.teamHierarchy[teamName] = { gerencia, diretoria, coordenador, coordenadorEmail };
    }

    // Se informou coordenador, garantir que ele esteja cadastrado e vinculado em state.responsaveis
    if (coordenador) {
        if (!Array.isArray(state.responsaveis)) {
            state.responsaveis = [];
        }
        const existingResp = state.responsaveis.find(r => r && r.name && r.name.toLowerCase().trim() === coordenador.toLowerCase().trim());
        if (existingResp) {
            existingResp.area = teamName;
            if (coordenadorEmail) existingResp.email = coordenadorEmail;
        } else {
            state.responsaveis.push({
                name: coordenador,
                email: coordenadorEmail,
                area: teamName,
                horasDia: null,
                absenteismo: null,
                diasUteis: null
            });
            state.responsaveis.sort((a, b) => a.name.localeCompare(b.name));
        }
    }

    saveState();
    if (modal) {
        delete modal.dataset.editTeam;
        modal.style.display = 'none';
    }
    refreshCurrentUserAssignedTeam();
    aplicarPerfilDeAcesso();
    renderCadastrosView();
    renderAreaFilterOptions();
    renderResponsavelFilterOptions();
    renderTable();
    renderBalancingTable();
    renderReviewTable();
}

// ORGANOGRAM FLOWCHART MODAL
function openOrganogramModal() {
    const modal = document.getElementById('modal-organogram');
    if (!modal) return;
    renderOrganogramFlowchart();
    modal.style.display = 'flex';
}

function closeOrganogramModal() {
    const modal = document.getElementById('modal-organogram');
    if (modal) modal.style.display = 'none';
}

function renderOrganogramFlowchart() {
    const container = document.getElementById('organogram-flowchart-content');
    if (!container) return;

    const hierarchy = state.teamHierarchy || {};
    const teams = state.teams || [];

    const diretoriaName = 'Diretoria de Operações';
    const gerenciasMap = {};

    teams.forEach(team => {
        const info = hierarchy[team] || { gerencia: 'Outras / Suporte', diretoria: 'Operações' };
        const gerencia = info.gerencia || 'Geral';
        if (!gerenciasMap[gerencia]) {
            gerenciasMap[gerencia] = [];
        }
        gerenciasMap[gerencia].push({
            team,
            coordenador: info.coordenador || '',
            coordenadorEmail: info.coordenadorEmail || ''
        });
    });

    let html = `
        <div class="tree-node-diretoria" style="margin-bottom: 2rem;">
            <div style="font-size: 1.1rem; font-weight: 700; color: var(--text-main, var(--text-primary));">
                <i class="fa-solid fa-building-columns" style="color: var(--color-primary); margin-right: 0.5rem;"></i> ${escapeHtml(diretoriaName)}
            </div>
            <span class="tree-node-badge">Diretoria Executiva</span>
        </div>
        <div class="tree-gerencias-row">
    `;

    const gerenciaNames = Object.keys(gerenciasMap).sort();
    gerenciaNames.forEach(gerName => {
        const teamList = gerenciasMap[gerName];
        html += `
            <div class="tree-gerencia-block">
                <div class="tree-node-gerencia">
                    <div style="font-weight: 700; color: var(--text-main, var(--text-primary)); font-size: 0.95rem;">
                        <i class="fa-solid fa-folder-tree" style="color: #60a5fa; margin-right: 0.4rem;"></i> ${escapeHtml(gerName)}
                    </div>
                    <span class="tree-node-badge" style="color: #93c5fd;">Gerência Operacional</span>
                </div>
                <div class="tree-teams-row">
        `;

        teamList.forEach(t => {
            const teamMemberCount = (state.responsaveis || []).filter(r => r.area === t.team).length;
            const teamProcessCount = (state.processes || []).filter(p => p.area === t.team).length;
            html += `
                <div class="tree-node-team">
                    <div style="font-weight: 600; color: var(--text-primary); font-size: 0.88rem;">
                        <i class="fa-solid fa-users" style="color: var(--color-primary); margin-right: 0.3rem;"></i> ${escapeHtml(t.team)}
                    </div>
                    ${t.coordenador ? `<div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.2rem;"><i class="fa-solid fa-user-tie"></i> ${escapeHtml(t.coordenador)}</div>` : ''}
                    <div style="display: flex; justify-content: center; gap: 0.6rem; font-size: 0.72rem; color: var(--text-muted); margin-top: 0.35rem;">
                        <span><i class="fa-solid fa-user"></i> ${teamMemberCount} integrantes</span>
                        <span>•</span>
                        <span><i class="fa-solid fa-list-check"></i> ${teamProcessCount} demandas</span>
                    </div>
                </div>
            `;
        });

        html += `
                </div>
            </div>
        `;
    });

    html += `</div>`;
    container.innerHTML = html;
}

// ============================================================
// APP MODULES & ENVIRONMENT MANAGEMENT (ATENDIMENTO x OPERAÇÕES)
// ============================================================
const APP_MODULES = {
    operacoes: {
        key: 'operacoes',
        name: 'Operações',
        nameEs: 'Operaciones',
        icon: 'fa-gears',
        colorClass: 'mod-operacoes',
        defaultView: 'dashboard',
        views: ['dashboard', 'history', 'cadastros', 'automations', 'access-control']
    },
    atendimento: {
        key: 'atendimento',
        name: 'Atendimento',
        nameEs: 'Atención',
        icon: 'fa-headset',
        colorClass: 'mod-atendimento',
        defaultView: 'sizing',
        views: ['sizing', 'diag-import', 'diag-dashboard']
    }
};

let currentModule = null; // 'operacoes' | 'atendimento'

function getModuleForView(view) {
    if (view === 'sizing' || view === 'diag-dashboard' || view === 'diag-import') return 'atendimento';
    return 'operacoes';
}

function updateModuleHeaderSwitcher() {
    const btn = document.getElementById('btn-switch-module');
    const label = document.getElementById('module-switch-label');
    const icon = document.getElementById('module-switch-icon');
    const bcModule = document.getElementById('bc-module-title');

    const modKey = currentModule || 'operacoes';
    const mod = APP_MODULES[modKey] || APP_MODULES.operacoes;
    const displayName = currentCountry === 'HISPANA' ? mod.nameEs : mod.name;

    if (label) label.textContent = displayName;
    if (bcModule) bcModule.textContent = displayName;
    if (icon) {
        icon.className = `fa-solid ${mod.icon}`;
    }
    if (btn) {
        btn.classList.remove('mod-operacoes', 'mod-atendimento');
        btn.classList.add(mod.colorClass);
    }
}

function applyModuleVisibility() {
    if (!currentModule) return;

    const isHsp = currentCountry === 'HISPANA';
    const isAdmin = currentUser.perfil === 'ADMIN';

    // 1. Filtrar itens do menu lateral e rótulos de seção de acordo com o módulo ativo
    document.querySelectorAll('.sidebar-menu [data-module]').forEach(el => {
        const itemModule = el.getAttribute('data-module');
        if (itemModule === currentModule) {
            // Verificar restrições de país (ex: Atendimento não permitido na Hispana)
            if (isHsp && itemModule === 'atendimento') {
                el.style.display = 'none';
                return;
            }
            // Balanceamento desativado/ocultado globalmente
            if (el.dataset && el.dataset.view === 'balancing') {
                el.style.display = 'none';
                return;
            }
            // Histórico e Automações desativados na Hispana temporariamente
            if (isHsp && el.dataset && (el.dataset.view === 'history' || el.dataset.view === 'automations')) {
                el.style.display = 'none';
                return;
            }
            // Verificar permissão ADMIN
            if (el.getAttribute('data-permissao') === 'ADMIN' && !isAdmin) {
                el.style.display = 'none';
                return;
            }
            el.style.display = (el.tagName === 'LI' && el.classList.contains('menu-section-label')) ? 'block' : 'flex';
        } else {
            el.style.display = 'none';
        }
    });

    // 2. Atualizar botão e breadcrumb do seletor no header
    updateModuleHeaderSwitcher();
}

function showModuleSelector() {
    const overlay = document.getElementById('module-selector-overlay');
    if (!overlay) return;

    // Atualizar dados do usuário no chip do seletor
    const emailEl = document.getElementById('module-user-email');
    const roleEl = document.getElementById('module-user-role');
    const countryEl = document.getElementById('module-user-country');
    const greetEl = document.getElementById('module-selector-greet');
    const closeBtn = document.getElementById('btn-close-module-selector');

    const firstName = (currentUser.nome || 'Usuário').split(' ')[0];
    if (greetEl) {
        if (currentCountry === 'HISPANA') {
            greetEl.textContent = `¡Hola, ${firstName}! ¿A dónde vamos hoy?`;
        } else {
            greetEl.textContent = `Olá, ${firstName}! Para onde vamos hoje?`;
        }
    }

    if (emailEl) emailEl.textContent = currentUser.email || 'usuario@exemplo.com';
    if (roleEl) {
        roleEl.textContent = currentUser.perfil || 'CONSULTA';
        roleEl.className = 'role role-' + (currentUser.perfil || 'consulta').toLowerCase();
    }
    if (countryEl) {
        countryEl.textContent = currentCountry === 'HISPANA' ? '🌐 Hispana' : '🇧🇷 Brasil';
    }

    // Controle do card Atendimento para Hispana (desabilitado com badge)
    const cardAtendimento = document.getElementById('card-module-atendimento');
    const badgeAtendimento = document.getElementById('module-soon-badge-atendimento');
    if (cardAtendimento) {
        if (currentCountry === 'HISPANA') {
            cardAtendimento.classList.add('is-disabled');
            cardAtendimento.disabled = true;
            if (badgeAtendimento) badgeAtendimento.style.display = 'inline-block';
        } else {
            cardAtendimento.classList.remove('is-disabled');
            cardAtendimento.disabled = false;
            if (badgeAtendimento) badgeAtendimento.style.display = 'none';
        }
    }

    // Se o usuário já selecionou um módulo antes (abriu pelo botão do header), exibe botão de fechar
    if (currentModule) {
        if (closeBtn) closeBtn.style.display = 'inline-flex';
    } else {
        if (closeBtn) closeBtn.style.display = 'none';
    }

    overlay.style.display = 'flex';
}

function openModuleSelectorModal() {
    showModuleSelector();
}

function closeModuleSelectorModal() {
    if (!currentModule) return; // Escolha obrigatória no login
    const overlay = document.getElementById('module-selector-overlay');
    if (overlay) overlay.style.display = 'none';
}

function selectModule(moduleKey) {
    if (moduleKey === 'atendimento' && currentCountry === 'HISPANA') {
        showToast('O módulo Atendimento está disponível apenas para o Brasil no momento.', 'warning');
        return;
    }

    currentModule = moduleKey;
    const overlay = document.getElementById('module-selector-overlay');
    if (overlay) overlay.style.display = 'none';

    applyModuleVisibility();

    const targetView = APP_MODULES[moduleKey]?.defaultView || 'dashboard';
    switchToView(targetView);
}

// ============================================================
// VIEW METADATA & BREADCRUMB / HEADER MANAGEMENT
// ============================================================
const VIEW_META = {
    'dashboard': {
        title: 'Dashboard',
        section: 'Geral',
        subtitle: 'Visão operacional de volumes mensais, FTEs requeridos e capacidade por equipe.'
    },
    'history': {
        title: 'Histórico',
        section: 'Geral',
        subtitle: 'Snapshots mensais salvos e evolução temporal dos volumes operacionais.'
    },
    'cadastros': {
        title: 'Cadastros',
        section: 'Gestão',
        subtitle: 'Estrutura organizacional, equipes, colaboradores responsáveis e catálogo de atividades.'
    },
    'balancing': {
        title: 'Balanceamento',
        section: 'Gestão',
        subtitle: 'Planejamento diário de backlog e comparação de capacidade alocada vs. necessária.'
    },
    'automations': {
        title: 'Automações (RPA)',
        section: 'Gestão',
        subtitle: 'Quadro analítico de processos robotizados, FTEs absorvidos e horas economizadas.'
    },
    'access-control': {
        title: 'Controle de Acesso',
        section: 'Administração',
        subtitle: 'Gestão centralizada de usuários, atribuição de perfis (ADMIN/OPERADOR/CONSULTA) e vinculação de equipes.'
    },
    'sizing': {
        title: 'Redimensionamento de Capacidade',
        section: 'Gestão',
        subtitle: 'Dimensionamento de workforce (WFM) com Erlang C, premissas NR17 e governança contratual.'
    },
    'diag-dashboard': {
        title: 'Diagnóstico do Cliente',
        section: 'Atendimento',
        subtitle: 'Visão consolidada de fechamento mensal: dinâmica de volumetria e efetividade de atendimento (SLA 7 dias).'
    },
    'diag-import': {
        title: 'Importação de Bases',
        section: 'Atendimento',
        subtitle: 'Carga de planilhas mensais dos 4 canais de atendimento e governança de regras De-Para.'
    }
};

function updateViewHeader(view) {
    const meta = VIEW_META[view] || { title: view, section: 'Visão Geral', subtitle: '' };
    
    const titleEl = document.getElementById('app-view-title');
    const sectionEl = document.getElementById('bc-section-title');
    const pageEl = document.getElementById('bc-page-title');
    const subtitleEl = document.getElementById('app-view-subtitle');
    const bcModuleEl = document.getElementById('bc-module-title');
    
    if (titleEl) titleEl.textContent = meta.title;
    if (sectionEl) sectionEl.textContent = meta.section;
    if (pageEl) pageEl.textContent = meta.title;
    if (subtitleEl) subtitleEl.textContent = meta.subtitle;

    const modKey = currentModule || getModuleForView(view);
    if (bcModuleEl && APP_MODULES[modKey]) {
        bcModuleEl.textContent = currentCountry === 'HISPANA' ? APP_MODULES[modKey].nameEs : APP_MODULES[modKey].name;
    }

    // Ocultar filtros globais de área/responsável na visão Atendimento (pois Canais têm parâmetros próprios)
    const globalFiltersEl = document.getElementById('header-global-filters');
    if (globalFiltersEl) {
        globalFiltersEl.style.display = (modKey === 'atendimento') ? 'none' : 'flex';
    }

    // Control visibility of action buttons per view
    const btnReset = document.getElementById('btn-reset-global-state');
    const btnExport = document.getElementById('btn-export-csv');
    const btnPrint = document.getElementById('btn-print');
    
    if (btnReset) btnReset.style.display = (view === 'cadastros' && currentUser.perfil === 'ADMIN') ? 'inline-flex' : 'none';
    if (btnExport) btnExport.style.display = (view === 'dashboard' || view === 'cadastros' || view === 'balancing' || view === 'automations' || view === 'history' || view === 'sizing') ? 'inline-flex' : 'none';
    if (btnPrint) btnPrint.style.display = (view === 'dashboard' || view === 'cadastros' || view === 'balancing' || view === 'automations' || view === 'history' || view === 'sizing') ? 'inline-flex' : 'none';
}

function switchToView(view) {
    if (!view || view === 'balancing') view = 'dashboard';
    const targetEl = document.getElementById(`view-${view}`);
    if (!targetEl) view = 'dashboard';

    // Auto-sync currentModule apenas se já houver um módulo ativo selecionado
    const targetModule = getModuleForView(view);
    if (currentModule && currentModule !== targetModule) {
        currentModule = targetModule;
    }

    // Se o seletor de módulos estiver aberto e já houver módulo ativo, fechar
    if (currentModule) {
        const overlay = document.getElementById('module-selector-overlay');
        if (overlay && overlay.style.display !== 'none') {
            overlay.style.display = 'none';
        }
        applyModuleVisibility();
    }

    // Verify RBAC access
    const menuItem = document.querySelector(`.sidebar-menu .menu-item[data-view="${view}"]`);
    if (menuItem && (menuItem.getAttribute('data-rbac-hidden') === 'true' || menuItem.style.display === 'none')) {
        view = 'dashboard';
        currentModule = getModuleForView(view);
        applyModuleVisibility();
    }

    // Update active menu item
    document.querySelectorAll('.sidebar-menu .menu-item').forEach(mi => {
        if (mi.dataset.view === view) {
            mi.classList.add('active');
        } else {
            mi.classList.remove('active');
        }
    });

    // Show selected view
    document.querySelectorAll('.tab-view').forEach(tv => tv.style.display = 'none');
    const activeViewEl = document.getElementById(`view-${view}`);
    if (activeViewEl) activeViewEl.style.display = 'block';

    // Update Header and hash
    updateViewHeader(view);
    if (window.location.hash !== `#/${view}`) {
        window.history.replaceState(null, '', `#/${view}`);
    }

    // Render view content
    if (view === 'cadastros') {
        renderCadastrosView();
    } else if (view === 'dashboard') {
        renderTable();
    } else if (view === 'balancing') {
        renderBalancingTable();
    } else if (view === 'automations') {
        renderAutomationsView();
    } else if (view === 'history') {
        initHistoryView();
    } else if (view === 'access-control') {
        renderAccessControlView();
    } else if (view === 'sizing') {
        renderSizingView();
    } else if (view === 'diag-dashboard') {
        renderDiagDashboardView();
    } else if (view === 'diag-import') {
        renderDiagImportView();
    }
}

// GLOBAL FILTER SYNCHRONIZATION
let _isSyncingFilters = false;

function applyGlobalFilter(areaVal, respVal) {
    if (_isSyncingFilters) return;
    _isSyncingFilters = true;

    try {
        // 1. If area is changing, re-render the Responsáveis dropdowns filtered by the new area
        if (areaVal !== undefined) {
            renderResponsavelFilterOptions(areaVal);
        }

        // 2. Sync Dashboard filters
        const fArea = document.getElementById('filter-area');
        const fResp = document.getElementById('filter-responsavel');
        if (fArea && areaVal !== undefined) fArea.value = areaVal;
        if (fResp && respVal !== undefined) fResp.value = respVal;

        // 3. Sync Balancing filters
        const fAreaBal = document.getElementById('filter-area-balancing');
        const fRespBal = document.getElementById('filter-responsavel-balancing');
        if (fAreaBal && areaVal !== undefined) fAreaBal.value = areaVal;
        if (fRespBal && respVal !== undefined) fRespBal.value = respVal;

        // 4. Sync Review filters
        const fAreaRev = document.getElementById('filter-area-review');
        const fRespRev = document.getElementById('filter-responsavel-review');
        if (fAreaRev && areaVal !== undefined) fAreaRev.value = areaVal;
        if (fRespRev && respVal !== undefined) fRespRev.value = respVal;

        // 5. Sync RPA filter
        const fAreaRpa = document.getElementById('filter-area-rpa');
        if (fAreaRpa && areaVal !== undefined) fAreaRpa.value = areaVal === 'all' ? '' : areaVal;

        // 6. Sync Cadastros filter
        const fAreaCad = document.getElementById('cadastros-filter-area');
        const fRespCad = document.getElementById('cadastros-filter-resp');
        if (fAreaCad && areaVal !== undefined) fAreaCad.value = areaVal === 'all' ? '' : areaVal;
        if (fRespCad && respVal !== undefined) fRespCad.value = respVal === 'all' ? '' : respVal;

        // 7. Trigger active view refresh
        const activeView = document.querySelector('.tab-view[style*="block"]')?.id?.replace('view-', '') || 'dashboard';
        if (activeView === 'dashboard') renderTable();
        else if (activeView === 'balancing') renderBalancingTable();
        else if (activeView === 'automations') renderAutomationsView();
        else if (activeView === 'cadastros') renderCadastrosTable();
        else if (activeView === 'review') renderReviewTable();
    } finally {
        _isSyncingFilters = false;
    }
}

function syncGlobalFiltersToHeader(areaVal, respVal) {
    if (_isSyncingFilters) return;
    _isSyncingFilters = true;
    try {
        if (areaVal !== undefined) {
            renderResponsavelFilterOptions(areaVal);
        }
        const gArea = document.getElementById('global-filter-area');
        const gResp = document.getElementById('global-filter-resp');
        if (gArea && areaVal !== undefined) gArea.value = areaVal;
        if (gResp && respVal !== undefined) gResp.value = respVal;
    } finally {
        _isSyncingFilters = false;
    }
}

// SETUP REGISTERED EVENT LISTENERS
function setupEventListeners() {
    // Menu Tab Switcher (Delegated to switchToView)
    document.querySelectorAll('.sidebar-menu .menu-item').forEach(item => {
        item.addEventListener('click', (e) => {
            const menuItem = e.currentTarget;
            if (menuItem.getAttribute('data-rbac-hidden') === 'true' || menuItem.style.display === 'none') return;
            const view = menuItem.dataset.view;
            switchToView(view);
        });
    });

    // Hash change event (Back/Forward browser buttons)
    window.addEventListener('hashchange', () => {
        const hashView = (window.location.hash || '').replace('#/', '').trim();
        if (hashView && VIEW_META[hashView]) {
            switchToView(hashView);
        }
    });

    // Global Header Filters
    const gFilterArea = document.getElementById('global-filter-area');
    if (gFilterArea) {
        gFilterArea.addEventListener('change', (e) => {
            applyGlobalFilter(e.target.value, undefined);
        });
    }

    const gFilterResp = document.getElementById('global-filter-resp');
    if (gFilterResp) {
        gFilterResp.addEventListener('change', (e) => {
            applyGlobalFilter(undefined, e.target.value);
        });
    }

    // Initialize Capacity Modal Listeners
    setupModalParametersListeners();

    // Organogram Modal Listeners
    const btnCloseOrganogram = document.getElementById('btn-close-organogram');
    const btnCloseOrganogramFooter = document.getElementById('btn-close-organogram-footer');
    const modalOrganogram = document.getElementById('modal-organogram');
    if (btnCloseOrganogram) btnCloseOrganogram.addEventListener('click', closeOrganogramModal);
    if (btnCloseOrganogramFooter) btnCloseOrganogramFooter.addEventListener('click', closeOrganogramModal);
    if (modalOrganogram) {
        modalOrganogram.addEventListener('click', (e) => {
            if (e.target === modalOrganogram) closeOrganogramModal();
        });
    }

    // Global parameters button trigger
    const btnGlobalParams = document.getElementById('btn-global-params');
    if (btnGlobalParams) {
        btnGlobalParams.addEventListener('click', () => {
            openCapacityModal();
        });
    }

    // Select All Checkbox in Cadastros view
    const selectAllCheckbox = document.getElementById('cadastros-select-all');
    if (selectAllCheckbox) {
        selectAllCheckbox.addEventListener('change', (e) => {
            const isChecked = e.target.checked;
            const checkboxes = document.querySelectorAll('.cadastros-row-checkbox');
            checkboxes.forEach(cb => {
                cb.checked = isChecked;
            });
            updateBulkDeleteState();
        });
    }

    // Bulk Delete Action in Cadastros view
    const btnBulkDeleteSelected = document.getElementById('btn-cadastros-delete-selected');
    if (btnBulkDeleteSelected) {
        btnBulkDeleteSelected.addEventListener('click', () => {
            if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Perfil ADMIN necessário.'); return; }
            const checkedBoxes = document.querySelectorAll('.cadastros-row-checkbox:checked');
            const idsToDelete = [...checkedBoxes].map(cb => cb.dataset.id);
            if (idsToDelete.length === 0) return;
            
            if (confirm(`Deseja realmente excluir as ${idsToDelete.length} atividades selecionadas?`)) {
                state.processes = state.processes.filter(p => !idsToDelete.includes(p.id));
                saveState();
                
                // Reset select all checkbox
                const selectAllCb = document.getElementById('cadastros-select-all');
                if (selectAllCb) selectAllCb.checked = false;
                if (btnBulkDeleteSelected) btnBulkDeleteSelected.style.display = 'none';
                
                renderCadastrosView();
                renderTable();
                renderBalancingTable();
                renderReviewTable();
            }
        });
    }

    // Theme Toggle
    const themeToggleEl = document.getElementById('theme-toggle');
    if (themeToggleEl) {
        themeToggleEl.addEventListener('click', () => {
            const isDark = document.body.classList.contains('dark-theme');
            if (isDark) {
                document.body.classList.remove('dark-theme');
                document.body.classList.add('light-theme');
                localStorage.setItem('theme', 'light-theme');
            } else {
                document.body.classList.remove('light-theme');
                document.body.classList.add('dark-theme');
                localStorage.setItem('theme', 'dark-theme');
            }
            updateChartsTheme();
        });
    }

    // Área & Owner filter triggers with 2-way sync to global header filters
    const filterAreaEl = document.getElementById('filter-area');
    if (filterAreaEl) {
        filterAreaEl.addEventListener('change', () => {
            syncGlobalFiltersToHeader(filterAreaEl.value, undefined);
            renderTable();
        });
    }

    const filterRespEl = document.getElementById('filter-responsavel');
    if (filterRespEl) {
        filterRespEl.addEventListener('change', () => {
            syncGlobalFiltersToHeader(undefined, filterRespEl.value);
            renderTable();
        });
    }

    const filterAreaBalEl = document.getElementById('filter-area-balancing');
    if (filterAreaBalEl) {
        filterAreaBalEl.addEventListener('change', () => {
            syncGlobalFiltersToHeader(filterAreaBalEl.value, undefined);
            renderBalancingTable();
        });
    }

    const filterRespBalEl = document.getElementById('filter-responsavel-balancing');
    if (filterRespBalEl) {
        filterRespBalEl.addEventListener('change', () => {
            syncGlobalFiltersToHeader(undefined, filterRespBalEl.value);
            renderBalancingTable();
        });
    }

    const filterAreaRevEl = document.getElementById('filter-area-review');
    if (filterAreaRevEl) {
        filterAreaRevEl.addEventListener('change', () => {
            renderReviewTable();
        });
    }

    const filterRespRevEl = document.getElementById('filter-responsavel-review');
    if (filterRespRevEl) {
        filterRespRevEl.addEventListener('change', () => {
            renderReviewTable();
        });
    }

    // Bulk select checkbox header
    const checkAllEl = document.getElementById('check-all');
    if (checkAllEl) {
        checkAllEl.addEventListener('change', (e) => {
            const isChecked = e.target.checked;
            const checkboxes = document.querySelectorAll('.row-checkbox');
            checkboxes.forEach(cb => {
                cb.checked = isChecked;
            });
            updateDeleteSelectedButton();
        });
    }

    // Cadastros - Nova Equipe modal (open/close/save handled by global functions below)

    // Cadastros - Add Responsible button
    const handleAddResponsible = () => {
        if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR necessário.'); return; }
        const respInput = document.getElementById('input-new-responsible');
        const emailInput = document.getElementById('input-new-responsible-email');
        if (!respInput) return;
        const respName = respInput.value.trim();
        const respEmail = emailInput ? emailInput.value.trim() : '';
        if (!respName) {
            alert("Por favor, digite o nome do responsável.");
            return;
        }
        
        const teamSelect = document.getElementById('select-new-responsible-team');
        let selectedTeam = teamSelect ? teamSelect.value : '';
        if (!selectedTeam) {
            alert("Por favor, selecione a equipe.");
            if (teamSelect) teamSelect.focus();
            return;
        }

        // Se perfil for OPERADOR com equipe atribuída, só pode cadastrar para a sua equipe
        if (currentUser.perfil === 'OPERADOR' && currentUser.assignedTeam) {
            if (selectedTeam.toLowerCase().trim() !== currentUser.assignedTeam.toLowerCase().trim()) {
                alert(`Operadores só podem cadastrar responsáveis na sua própria equipe (${currentUser.assignedTeam}).`);
                return;
            }
        } else if (currentUser.perfil === 'OPERADOR' && !currentUser.assignedTeam) {
            alert("Seu usuário não possui uma equipe vinculada para cadastrar novos responsáveis.");
            return;
        }
        
        if (!Array.isArray(state.responsaveis)) {
            state.responsaveis = [];
        }
        
        const currentNames = state.responsaveis.map(r => (r && r.name ? r.name : String(r)).toLowerCase());
        if (currentNames.includes(respName.toLowerCase())) {
            alert("Este responsável já está cadastrado.");
            return;
        }

        if (respEmail) {
            const currentEmails = state.responsaveis.map(r => (r && r.email ? r.email : '').toLowerCase()).filter(Boolean);
            if (currentEmails.includes(respEmail.toLowerCase())) {
                alert("Este e-mail já está cadastrado para outro responsável.");
                return;
            }
        }
        
        state.responsaveis.push({
            name: respName,
            email: respEmail,
            area: selectedTeam || '',
            horasDia: null,
            absenteismo: null,
            diasUteis: null
        });
        state.responsaveis.sort((a, b) => a.name.localeCompare(b.name));
        
        saveState();
        respInput.value = '';
        if (emailInput) emailInput.value = '';
        refreshCurrentUserAssignedTeam();
        aplicarPerfilDeAcesso();
        renderCadastrosView();
        renderResponsavelFilterOptions();
        renderTable();
        renderBalancingTable();
        renderReviewTable();
    };

    const btnAddResp = document.getElementById('btn-add-responsible');
    if (btnAddResp) {
        btnAddResp.addEventListener('click', handleAddResponsible);
    }

    const inputResp = document.getElementById('input-new-responsible');
    if (inputResp) {
        inputResp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleAddResponsible();
            }
        });
    }

    // Helper para vincular eventos de forma segura
    const safeAddListener = (id, event, handler) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(event, handler);
    };

    // Cadastros - Add Activity row (opens modal)
    safeAddListener('btn-cadastros-add-row', 'click', () => {
        openAddActivityModal();
    });

    // Cadastros - Import Excel buttons
    safeAddListener('btn-cadastros-import-excel', 'click', () => {
        const input = document.getElementById('cadastros-import-excel-file');
        if (input) input.click();
    });

    safeAddListener('cadastros-import-excel-file', 'change', (e) => {
        const file = e.target.files[0];
        if (file) {
            importExcelFile(file);
            e.target.value = ''; // Reset input
        }
    });

    // Backlog Action Buttons
    safeAddListener('btn-import-active-volumes', 'click', () => {
        if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR necessário.'); return; }
        state.processes.forEach(proc => {
            if (podeEditarArea(proc.area)) {
                const hasVolume = proc.volume !== null && proc.volume !== '';
                proc.backlogVolume = hasVolume ? proc.volume : (proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? proc.qtdExecucao : '');
            }
        });
        saveState();
        renderBalancingTable();
    });

    safeAddListener('btn-clear-backlog-volumes', 'click', () => {
        if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Perfil ADMIN necessário.'); return; }
        state.processes.forEach(proc => {
            proc.backlogVolume = '';
        });
        saveState();
        renderBalancingTable();
    });

    safeAddListener('btn-load-example', 'click', () => {
        loadExampleData();
    });

    safeAddListener('btn-empty-load-example', 'click', () => {
        loadExampleData();
    });

    safeAddListener('btn-reset', 'click', () => {
        if (confirm('Tem certeza que deseja limpar todos os dados do simulador?')) {
            resetSimulator();
        }
    });

    safeAddListener('btn-export-csv', 'click', () => {
        exportToCSV();
    });

    // History View Event Listeners
    safeAddListener('btn-save-history', 'click', () => {
        saveHistorySnapshot();
    });

    safeAddListener('filter-history-type', 'change', () => {
        populateHistoryItemOptions();
        renderHistoryChart();
    });

    safeAddListener('filter-history-item', 'change', () => {
        renderHistoryChart();
    });

    safeAddListener('btn-print', 'click', () => {
        window.print();
    });

    // Module Selector Overlay backdrop and escape key listeners
    const moduleOverlay = document.getElementById('module-selector-overlay');
    if (moduleOverlay) {
        moduleOverlay.addEventListener('click', (e) => {
            if (e.target === moduleOverlay && currentModule) {
                closeModuleSelectorModal();
            }
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && currentModule) {
            const overlay = document.getElementById('module-selector-overlay');
            if (overlay && overlay.style.display !== 'none') {
                closeModuleSelectorModal();
            }
        }
    });
}

// BUILD PROCESS TABLE DOM (DASHBOARD TAB)
function renderTable() {
    const tableBody = document.getElementById('table-body');
    const emptyState = document.getElementById('empty-state');
    const filterValue = document.getElementById('filter-area').value;
    const respFilter = document.getElementById('filter-responsavel').value;
    
    if (!tableBody) return;
    tableBody.innerHTML = '';
    
    const filteredProcesses = state.processes.filter(p => {
        const areaMatch = filterValue === 'all' || p.area === filterValue;
        const respMatch = matchesRespFilter(p, respFilter);
        return areaMatch && respMatch;
    });
    filteredProcesses.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

    if (filteredProcesses.length === 0) {
        if (state.processes.length === 0) {
            emptyState.style.display = 'flex';
            document.getElementById('fte-table').style.display = 'none';
        } else {
            emptyState.style.display = 'none';
            document.getElementById('fte-table').style.display = 'table';
            
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="8" style="text-align: center; color: var(--text-muted); padding: 2rem;">${t('empty_no_activities_filter', 'Nenhuma atividade cadastrada nesta busca/filtro.')}</td>`;
            tableBody.appendChild(tr);
        }
        updateCalculations();
        return;
    } else {
        emptyState.style.display = 'none';
        document.getElementById('fte-table').style.display = 'table';
    }

    filteredProcesses.forEach((proc) => {
        const tr = document.createElement('tr');
        tr.dataset.id = proc.id;
        if (proc.reviewStatus === 'Parar') {
            tr.className = 'row-review-stopped';
        }

        const canEditThisArea = podeEditarArea(proc.area);
        const isConsulta = currentUser.perfil === 'CONSULTA';
        const isRowDisabled = isConsulta || !canEditThisArea;
        
        tr.innerHTML = `
            <td>
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; width: 100%;">
                    <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                        <span style="font-weight: 500; color: var(--text-primary);">${escapeHtml(proc.name)}</span>
                        ${proc.produto ? `<span style="font-size: 0.72rem; padding: 0.15rem 0.45rem; border-radius: 12px; background: rgba(99, 102, 241, 0.12); color: #818cf8; border: 1px solid rgba(99, 102, 241, 0.25); font-weight: 500;"><i class="fa-solid fa-box-open" style="font-size: 0.65rem; margin-right: 0.25rem;"></i>${escapeHtml(proc.produto)}</span>` : ''}
                        ${isRpaActivity(proc) ? `<span style="font-size: 0.72rem; padding: 0.15rem 0.45rem; border-radius: 12px; background: rgba(139, 92, 246, 0.15); color: #a78bfa; border: 1px solid rgba(139, 92, 246, 0.3); font-weight: 600;"><i class="fa-solid fa-robot" style="font-size: 0.65rem; margin-right: 0.25rem;"></i>RPA</span>` : ''}
                    </div>
                    ${proc.reviewStatus && proc.reviewStatus !== 'Manter' ? `<span class="badge-review badge-review-${proc.reviewStatus.toLowerCase()}">${proc.reviewStatus}</span>` : ''}
                </div>
            </td>
            <td>
                <span class="badge-area" style="font-size: 0.85rem; padding: 0.25rem 0.5rem; border-radius: 4px; background: rgba(235, 92, 39, 0.08); color: var(--color-primary); border: 1px solid rgba(235, 92, 39, 0.15);">${escapeHtml(proc.area || t('lbl_no_team', 'Sem Equipe'))}</span>
            </td>
            <td>
                <span style="font-size: 0.9rem; color: var(--text-secondary);">${escapeHtml(proc.responsavel || t('lbl_no_resp', 'Sem Responsável'))}</span>
            </td>
            <td class="consulta-hidden">
                <input type="number" class="input-volume" value="${proc.volume}" placeholder="---" min="0" ${isRowDisabled ? 'disabled style="opacity: 0.6; pointer-events: none;"' : ''}>
            </td>
            <td class="consulta-hidden">
                <input type="number" class="input-minutes" value="${proc.minutos}" placeholder="0" min="0" ${isRowDisabled ? 'disabled style="opacity: 0.6; pointer-events: none;"' : ''}>
            </td>
            <td class="consulta-hidden">
                <input type="number" class="input-qtd" value="${proc.qtdExecucao}" placeholder="---" min="0" ${isRowDisabled ? 'disabled style="opacity: 0.6; pointer-events: none;"' : ''}>
            </td>
            <td class="cell-hours admin-only">0.0h</td>
            <td class="cell-highlight-pct neon-text-secondary admin-only">0.00%</td>
        `;

        const volumeInput = tr.querySelector('.input-volume');
        const minutesInput = tr.querySelector('.input-minutes');
        const qtdInput = tr.querySelector('.input-qtd');

        if (!isRowDisabled) {
            volumeInput.addEventListener('input', (e) => {
                if (!podeEditarArea(proc.area)) return;
                const val = e.target.value;
                proc.volume = val !== '' ? parseFloat(val) : '';
                if (val !== '') {
                    proc.qtdExecucao = '';
                    qtdInput.value = '';
                }
                updateCalculations();
            });

            minutesInput.addEventListener('input', (e) => {
                if (!podeEditarArea(proc.area)) return;
                const val = e.target.value;
                proc.minutos = val !== '' ? parseFloat(val) : '';
                updateCalculations();
            });

            qtdInput.addEventListener('input', (e) => {
                if (!podeEditarArea(proc.area)) return;
                const val = e.target.value;
                proc.qtdExecucao = val !== '' ? parseFloat(val) : '';
                if (val !== '') {
                    proc.volume = '';
                    volumeInput.value = '';
                }
                updateCalculations();
            });
        }

        tableBody.appendChild(tr);
    });

    updateCalculations();
}

// RENDER PROCESS BACKLOGS (BALANCEAMENTO TAB)
function renderBalancingTable() {
    const balancingBody = document.getElementById('balancing-table-body');
    const emptyState = document.getElementById('balancing-empty-state');
    const filterValue = document.getElementById('filter-area-balancing').value;
    
    balancingBody.innerHTML = '';
    
    const respFilter = document.getElementById('filter-responsavel-balancing').value;
    const filteredProcesses = state.processes.filter(p => {
        const areaMatch = filterValue === 'all' || p.area === filterValue;
        const respMatch = matchesRespFilter(p, respFilter);
        return areaMatch && respMatch;
    });
    filteredProcesses.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

    if (filteredProcesses.length === 0) {
        if (state.processes.length === 0) {
            emptyState.style.display = 'flex';
            document.getElementById('balancing-table').style.display = 'none';
        } else {
            emptyState.style.display = 'none';
            document.getElementById('balancing-table').style.display = 'table';
            
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="7" style="text-align: center; color: var(--text-muted); padding: 2rem;">${t('empty_no_activities_filter', 'Nenhuma atividade cadastrada nesta busca/filtro.')}</td>`;
            balancingBody.appendChild(tr);
        }
        updateBalancingCalculations();
        return;
    } else {
        emptyState.style.display = 'none';
        document.getElementById('balancing-table').style.display = 'table';
    }

    filteredProcesses.forEach(proc => {
        const tr = document.createElement('tr');
        tr.dataset.id = proc.id;
        tr.style.cursor = 'pointer';
        if (proc.reviewStatus === 'Parar') {
            tr.className = 'row-review-stopped';
        }
        
        const isTempoFrequencia = proc.qtdExecucao !== null && proc.qtdExecucao !== '' && parseFloat(proc.qtdExecucao) > 0;
        const minutes = proc.minutos || 0;
        const canEditThisArea = podeEditarArea(proc.area);
        
        let volumeFieldHtml = '';
        if (proc.reviewStatus === 'Parar') {
            volumeFieldHtml = `<input type="text" class="input-backlog-volume" value="${t('status_stopped_no_fte', 'Parado (Sem FTE)')}" disabled style="opacity: 0.6; cursor: not-allowed; text-align: center; background: rgba(255, 255, 255, 0.02);">`;
        } else if (isTempoFrequencia) {
            volumeFieldHtml = `<input type="text" class="input-backlog-volume" value="${t('status_routine_fixed', 'Rotina (Fixa)')}" disabled style="opacity: 0.6; cursor: not-allowed; text-align: center; background: rgba(255, 255, 255, 0.02);">`;
        } else if (!canEditThisArea) {
            const hasBacklog = proc.backlogVolume !== undefined && proc.backlogVolume !== '';
            const backlogVolVal = hasBacklog ? parseFloat(proc.backlogVolume) : '';
            volumeFieldHtml = `<input type="number" class="input-backlog-volume" value="${backlogVolVal}" placeholder="---" disabled style="opacity: 0.6; cursor: not-allowed; text-align: center; pointer-events: none;">`;
        } else {
            const hasBacklog = proc.backlogVolume !== undefined && proc.backlogVolume !== '';
            const backlogVolVal = hasBacklog ? parseFloat(proc.backlogVolume) : '';
            volumeFieldHtml = `<input type="number" class="input-backlog-volume" value="${backlogVolVal}" placeholder="${t('placeholder_enter_backlog', 'Digite o backlog')}" min="0">`;
        }
        
        const reviewBadgeHtml = proc.reviewStatus && proc.reviewStatus !== 'Manter'
            ? `<span class="badge-review badge-review-${proc.reviewStatus.toLowerCase()}">${proc.reviewStatus}</span>`
            : '';

        tr.innerHTML = `
            <td style="font-weight: 500;">
                <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                    <span>${escapeHtml(proc.name)}</span>
                    ${proc.produto ? `<span style="font-size: 0.72rem; padding: 0.15rem 0.45rem; border-radius: 12px; background: rgba(99, 102, 241, 0.12); color: #818cf8; border: 1px solid rgba(99, 102, 241, 0.25); font-weight: 500;"><i class="fa-solid fa-box-open" style="font-size: 0.65rem; margin-right: 0.25rem;"></i>${escapeHtml(proc.produto)}</span>` : ''}
                    ${reviewBadgeHtml}
                </div>
            </td>
            <td>
                <span class="badge" style="margin-left: 0; background: rgba(235, 92, 39, 0.15); border: 1px solid var(--color-primary); color: var(--color-primary); box-shadow: none;">
                    ${escapeHtml(proc.area || t('lbl_no_team', 'Sem Equipe'))}
                </span>
            </td>
            <td>
                <span style="font-size: 0.9rem; color: var(--text-secondary);">${escapeHtml(proc.responsavel || t('lbl_no_resp', 'Sem Responsável'))}</span>
            </td>
            <td>${minutes.toFixed(0)} min</td>
            <td>
                ${volumeFieldHtml}
            </td>
            <td class="cell-backlog-hours admin-only">0.0h</td>
            <td class="cell-backlog-fte neon-text-secondary admin-only">0.00%</td>
        `;
        
        if (!isTempoFrequencia && proc.reviewStatus !== 'Parar' && canEditThisArea) {
            const backlogInput = tr.querySelector('.input-backlog-volume');
            if (backlogInput) {
                backlogInput.addEventListener('input', (e) => {
                    if (!podeEditarArea(proc.area)) return;
                    const val = e.target.value;
                    proc.backlogVolume = val !== '' ? parseFloat(val) : '';
                    saveState();
                    updateBalancingCalculations();
                });
            }
        }
        
        // Click event to highlight corresponding area card on the right (ignore for Responsável and Backlog inputs)
        tr.addEventListener('click', (e) => {
            const td = e.target.closest('td');
            if (!td) return;
            
            const cellIndex = Array.from(td.parentNode.children).indexOf(td) + 1;
            if (e.target.tagName === 'INPUT' || cellIndex === 3 || cellIndex === 5) {
                return;
            }
            
            const areaName = proc.area;
            highlightAndFocusArea(areaName);
        });
        
        balancingBody.appendChild(tr);
    });

    updateBalancingCalculations();
}

function highlightAndFocusArea(areaName) {
    document.querySelectorAll('.area-alloc-card').forEach(card => {
        card.classList.remove('active-highlight');
    });
    
    const card = document.querySelector(`.area-alloc-card[data-area="${areaName}"]`);
    if (card) {
        card.classList.add('active-highlight');
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const input = card.querySelector('.input-area-allocation');
        if (input) {
            input.focus();
            input.select();
        }
    }
}

// UPDATE BULK DELETE ACTIONS VISIBILITY
function updateDeleteSelectedButton() {
    const checked = document.querySelectorAll('.row-checkbox:checked');
    const deleteBtn = document.getElementById('btn-delete-selected');
    const deleteCount = document.getElementById('delete-selected-count');
    
    if (deleteBtn && deleteCount) {
        if (checked.length > 0) {
            deleteBtn.style.display = 'inline-flex';
            deleteCount.textContent = checked.length;
        } else {
            deleteBtn.style.display = 'none';
        }
    }
}

// SIMULATOR LOGIC & CALCULATION ENGINE (DASHBOARD TAB)
function updateCalculations() {
    const horasDia = state.params.horasDia;
    const absenteismo = state.params.absenteismo / 100;
    const diasUteis = state.params.diasUteis;
    const filterValue = document.getElementById('filter-area').value;

    const horasRealDia = horasDia * (1 - absenteismo);
    const horasTrabalhoMes = horasRealDia * diasUteis;

    // Render global read-only parameter fields
    const elHorasReal = document.getElementById('val-horas-real');
    if (elHorasReal) elHorasReal.textContent = horasRealDia.toFixed(1) + 'h';
    
    const elHorasMes = document.getElementById('val-horas-mes');
    if (elHorasMes) elHorasMes.textContent = horasTrabalhoMes.toFixed(1) + 'h';
    
    const countBadge = document.getElementById('activity-count');
    if (countBadge) countBadge.textContent = state.processes.length;

    // Update Slider Displays
    const elValHorasDia = document.getElementById('val-horas-dia');
    if (elValHorasDia) elValHorasDia.textContent = horasDia.toFixed(1) + 'h';
    
    const elValAbs = document.getElementById('val-absenteismo');
    if (elValAbs) elValAbs.textContent = state.params.absenteismo + '%';
    
    const elValDias = document.getElementById('val-dias-uteis');
    if (elValDias) elValDias.textContent = diasUteis + 'd';

    let totalHoursAccum = 0;
    let totalFtePctAccum = 0;
    let filteredHoursAccum = 0;
    let filteredFtePctAccum = 0;

    const respFilter = document.getElementById('filter-responsavel').value;

    // Calculate details and update DOM rows directly
    const rows = document.querySelectorAll('#table-body tr');
    rows.forEach(row => {
        const id = row.dataset.id;
        const proc = state.processes.find(p => p.id === id);
        if (!proc) return;

        const isStopped = proc.reviewStatus === 'Parar';
        const hasVolume = proc.volume !== null && proc.volume !== '';
        const multiplier = isStopped ? 0 : (hasVolume ? parseFloat(proc.volume) : (proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? parseFloat(proc.qtdExecucao) : 0));
        const minutes = isStopped ? 0 : (proc.minutos !== null && proc.minutos !== '' ? parseFloat(proc.minutos) : 0);
        
        const totalMinutes = multiplier * minutes;
        const totalHours = totalMinutes / 60;
        
        // Dynamic capacity per process with rateio for multiple responsibles
        const resps = getProcessResponsaveis(proc);
        const respCount = resps.length > 0 ? resps.length : 1;
        const hoursPerResp = totalHours / respCount;
        let ftePct = 0;

        if (resps.length > 0) {
            resps.forEach(r => {
                const respParams = getResponsibleParams(r);
                const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
                const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
                if (pHorasTrabalhoMes > 0) {
                    ftePct += (hoursPerResp / pHorasTrabalhoMes) * 100;
                }
            });
        } else {
            const respParams = getResponsibleParams('');
            const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
            const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
            ftePct = pHorasTrabalhoMes > 0 ? (totalHours / pHorasTrabalhoMes) * 100 : 0;
        }

        filteredHoursAccum += totalHours;
        filteredFtePctAccum += ftePct;

        // Update cells directly in DOM
        const hoursCell = row.querySelector('.cell-hours');
        const pctCell = row.querySelector('.cell-highlight-pct');
        if (hoursCell) hoursCell.textContent = totalHours.toFixed(1) + 'h';
        if (pctCell) pctCell.textContent = ftePct.toFixed(2) + '%';
    });

    // Reutiliza filterValue e respFilter já declarados no topo da função (sem re-declarar com const)
    const currentFilterValue = document.getElementById('filter-area') ? document.getElementById('filter-area').value : 'all';
    const currentRespFilter = document.getElementById('filter-responsavel') ? document.getElementById('filter-responsavel').value : 'all';
    const isFiltered = (currentFilterValue !== 'all' || currentRespFilter !== 'all');

    const targetProcesses = isFiltered ? state.processes.filter(p => {
        const areaMatch = currentFilterValue === 'all' || p.area === currentFilterValue;
        const respMatch = matchesRespFilter(p, currentRespFilter);
        return areaMatch && respMatch;
    }) : state.processes;

    // Calculate stats for target processes (filtered or global)
    let targetHoursAccum = 0;
    let targetFtePctAccum = 0;
    let targetRpaCount = 0;
    let targetRpaFtePctAccum = 0;

    targetProcesses.forEach(proc => {
        const isStopped = proc.reviewStatus === 'Parar';
        const hasVolume = proc.volume !== null && proc.volume !== '';
        const multiplier = isStopped ? 0 : (hasVolume ? parseFloat(proc.volume) : (proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? parseFloat(proc.qtdExecucao) : 0));
        const minutes = isStopped ? 0 : (proc.minutos !== null && proc.minutos !== '' ? parseFloat(proc.minutos) : 0);
        
        const totalMinutes = multiplier * minutes;
        const totalHours = totalMinutes / 60;
        
        const resps = getProcessResponsaveis(proc);
        const respCount = resps.length > 0 ? resps.length : 1;
        const hoursPerResp = totalHours / respCount;
        let ftePct = 0;

        if (resps.length > 0) {
            resps.forEach(r => {
                const respParams = getResponsibleParams(r);
                const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
                const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
                if (pHorasTrabalhoMes > 0) {
                    ftePct += (hoursPerResp / pHorasTrabalhoMes) * 100;
                }
            });
        } else {
            const respParams = getResponsibleParams('');
            const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
            const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
            ftePct = pHorasTrabalhoMes > 0 ? (totalHours / pHorasTrabalhoMes) * 100 : 0;
        }

        targetHoursAccum += totalHours;
        targetFtePctAccum += ftePct;

        if (isRpaActivity(proc)) {
            targetRpaCount++;
            targetRpaFtePctAccum += ftePct;
        }
    });

    // Also calculate global total stats for global table footer
    state.processes.forEach(proc => {
        const isStopped = proc.reviewStatus === 'Parar';
        const hasVolume = proc.volume !== null && proc.volume !== '';
        const multiplier = isStopped ? 0 : (hasVolume ? parseFloat(proc.volume) : (proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? parseFloat(proc.qtdExecucao) : 0));
        const minutes = isStopped ? 0 : (proc.minutos !== null && proc.minutos !== '' ? parseFloat(proc.minutos) : 0);
        
        const totalMinutes = multiplier * minutes;
        const totalHours = totalMinutes / 60;
        
        const resps = getProcessResponsaveis(proc);
        const respCount = resps.length > 0 ? resps.length : 1;
        const hoursPerResp = totalHours / respCount;
        let ftePct = 0;

        if (resps.length > 0) {
            resps.forEach(r => {
                const respParams = getResponsibleParams(r);
                const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
                const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
                if (pHorasTrabalhoMes > 0) {
                    ftePct += (hoursPerResp / pHorasTrabalhoMes) * 100;
                }
            });
        } else {
            const respParams = getResponsibleParams('');
            const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
            const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
            ftePct = pHorasTrabalhoMes > 0 ? (totalHours / pHorasTrabalhoMes) * 100 : 0;
        }

        totalHoursAccum += totalHours;
        totalFtePctAccum += ftePct;
    });

    const targetFteDecAccum = targetFtePctAccum / 100;
    const totalFteDecAccum = totalFtePctAccum / 100;
    const targetRpaFteDecAccum = targetRpaFtePctAccum / 100;
    const totalCount = targetProcesses.length;
    const pctRpaCount = totalCount > 0 ? (targetRpaCount / totalCount * 100) : 0;

    // Calculate available capacity (total resources / FTEs) for the selected area or overall
    let targetCapacity = 0;
    if (isFiltered && currentFilterValue !== 'all') {
        const allocatedVal = state.areaAllocations && state.areaAllocations[currentFilterValue] !== undefined && state.areaAllocations[currentFilterValue] !== '' ? parseFloat(state.areaAllocations[currentFilterValue]) : 0;
        const teamMembersCount = (state.responsaveis || []).filter(r => (typeof r === 'object' && r && r.area === currentFilterValue)).length;
        if (allocatedVal > 0) {
            targetCapacity = allocatedVal;
        } else if (teamMembersCount > 0) {
            targetCapacity = teamMembersCount;
        } else {
            targetCapacity = state.params.teamSize || 0;
        }
    } else {
        let totalAllocatedSum = 0;
        if (state.areaAllocations) {
            Object.values(state.areaAllocations).forEach(val => {
                const num = parseFloat(val);
                if (!isNaN(num) && num > 0) totalAllocatedSum += num;
            });
        }
        if (totalAllocatedSum > 0) {
            targetCapacity = totalAllocatedSum;
        } else if ((state.responsaveis || []).length > 0) {
            targetCapacity = (state.responsaveis || []).length;
        } else {
            targetCapacity = state.params.teamSize || 0;
        }
    }

    const pctRpaFte = targetCapacity > 0 ? (targetRpaFteDecAccum / targetCapacity * 100) : 0;

    // Render Totals Rows in table footer
    document.getElementById('total-hours').textContent = totalHoursAccum.toFixed(1) + 'h';
    document.getElementById('total-fte-pct').textContent = totalFtePctAccum.toFixed(2) + '%';

    const rowTotalFiltered = document.getElementById('row-total-filtered');
    if (isFiltered) {
        rowTotalFiltered.style.display = 'table-row';
        document.getElementById('total-hours-filtered').textContent = filteredHoursAccum.toFixed(1) + 'h';
        document.getElementById('total-fte-pct-filtered').textContent = filteredFtePctAccum.toFixed(2) + '%';
    } else {
        rowTotalFiltered.style.display = 'none';
    }

    // Render Summary Widgets dynamically for the target (filtered or global) selection
    let pendingTimeCount = 0;
    targetProcesses.forEach(proc => {
        if (proc.reviewStatus === 'Parar') return;
        const isUnfilled = proc.minutos === null || proc.minutos === '' || proc.minutos === undefined || parseFloat(proc.minutos) <= 0;
        if (isUnfilled) {
            pendingTimeCount++;
        }
    });

    const elFteReq = document.getElementById('widget-fte-required');
    const elFteReqSub = document.getElementById('widget-fte-required-sub');
    if (elFteReq) {
        if (pendingTimeCount > 0) {
            elFteReq.innerHTML = `<span style="font-size: 1.15rem; color: #f59e0b; font-weight: 700;">${t('kpi_under_construction', 'Em construção')}</span>`;
            if (elFteReqSub) {
                elFteReqSub.textContent = `${pendingTimeCount} ${t('kpi_without_time', 'atividade(s) sem tempo')}`;
                elFteReqSub.style.color = '#f59e0b';
            }
        } else {
            elFteReq.textContent = targetFteDecAccum.toFixed(2);
            if (elFteReqSub) {
                elFteReqSub.textContent = isFiltered && currentFilterValue !== 'all' ? `${t('kpi_demand_in', 'Demanda em')} ${currentFilterValue}` : t('kpi_resources_needed', 'Recursos necessários');
                elFteReqSub.style.color = '';
            }
        }
    }

    // Update FTE da Área / Capacidade de Recursos (Total de funcionários cadastrados na área/geral)
    let targetResponsiblesCount = 0;
    if (isFiltered && currentFilterValue !== 'all') {
        targetResponsiblesCount = (state.responsaveis || []).filter(r => {
            const rArea = typeof r === 'object' ? r.area : '';
            return rArea === currentFilterValue;
        }).length;
    } else {
        targetResponsiblesCount = (state.responsaveis || []).length;
    }

    const elFteArea = document.getElementById('widget-fte-area');
    const elFteAreaSub = document.getElementById('widget-fte-area-sub');
    if (elFteArea) {
        elFteArea.textContent = targetResponsiblesCount;
        if (elFteAreaSub) {
            elFteAreaSub.textContent = isFiltered && currentFilterValue !== 'all' 
                ? `${t('kpi_team_in', 'Equipe em')} ${currentFilterValue}` 
                : t('kpi_fte_area_sub', 'Total de funcionários');
        }
    }
    
    const widgetActivity = document.getElementById('widget-activity-count');
    if (widgetActivity) {
        widgetActivity.textContent = totalCount;
    }

    const elRpaCount = document.getElementById('widget-rpa-count');
    if (elRpaCount) elRpaCount.textContent = targetRpaCount;

    const elRpaCountSub = document.getElementById('widget-rpa-count-sub');
    if (elRpaCountSub) elRpaCountSub.textContent = `${pctRpaCount.toFixed(1)}% ${t('kpi_of_activities', 'das atividades')}`;

    const elRpaFte = document.getElementById('widget-rpa-fte');
    if (elRpaFte) elRpaFte.textContent = targetRpaFteDecAccum.toFixed(2);

    const elRpaFteSub = document.getElementById('widget-rpa-fte-sub');
    if (elRpaFteSub) elRpaFteSub.textContent = `${pctRpaFte.toFixed(1)}% ${t('kpi_of_capacity', 'do capacity')}`;

    // Update placeholders for responsible overrides inputs in-place to avoid re-rendering layout
    const horasInputs = document.querySelectorAll('.override-horas');
    horasInputs.forEach(inp => {
        inp.placeholder = `${horasDia.toFixed(1)} (Padrão)`;
    });
    const absInputs = document.querySelectorAll('.override-absenteismo');
    absInputs.forEach(inp => {
        inp.placeholder = `${state.params.absenteismo}%`;
    });
    const diasInputs = document.querySelectorAll('.override-dias');
    diasInputs.forEach(inp => {
        inp.placeholder = `${diasUteis}d`;
    });

    saveState();
    renderCharts(targetFteDecAccum);

    // Propagate changes to balancing calculations if elements are loaded
    if (document.getElementById('balancing-table-body')) {
        updateBalancingCalculations();
    }
}

// UPDATE BALANCE LOGIC & CALCULATIONS (BALANCEAMENTO TAB)
function updateBalancingCalculations() {
    const teamSize = state.params.teamSize;
    const filterValue = document.getElementById('filter-area-balancing').value;

    let totalHoursAccum = 0;
    let totalFtePctAccum = 0;
    let filteredHoursAccum = 0;
    let filteredFtePctAccum = 0;

    const respFilter = document.getElementById('filter-responsavel-balancing').value;

    // Calculate row values in Balancing view DOM
    const rows = document.querySelectorAll('#balancing-table-body tr');
    rows.forEach(row => {
        const id = row.dataset.id;
        const proc = state.processes.find(p => p.id === id);
        if (!proc) return;

        const isTempoFrequencia = proc.qtdExecucao !== null && proc.qtdExecucao !== '' && parseFloat(proc.qtdExecucao) > 0;
        const minutes = proc.minutos || 0;
        const isStopped = proc.reviewStatus === 'Parar';

        const respParams = getResponsibleParams(proc.responsavel);
        const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);

        let totalHoursRow = 0;
        if (!isStopped) {
            if (isTempoFrequencia) {
                // Tempo x Frequência: distributed evenly across working days
                const qtdExec = parseFloat(proc.qtdExecucao) || 0;
                const dUteis = Math.max(1, respParams.diasUteis || state.params.diasUteis || 21);
                totalHoursRow = (qtdExec * minutes) / 60 / dUteis;
            } else {
                // Volume x Tempo: backlog to clear in the day
                const hasBacklog = proc.backlogVolume !== undefined && proc.backlogVolume !== '';
                const backlogVol = hasBacklog ? parseFloat(proc.backlogVolume) : 0;
                totalHoursRow = (backlogVol * minutes) / 60;
            }
        }

        const ftePct = pHorasRealDia > 0 ? (totalHoursRow / pHorasRealDia) * 100 : 0;

        filteredHoursAccum += totalHoursRow;
        filteredFtePctAccum += ftePct;

        // Update row columns directly in DOM
        const hoursCell = row.querySelector('.cell-backlog-hours');
        const fteCell = row.querySelector('.cell-backlog-fte');
        if (hoursCell) hoursCell.textContent = totalHoursRow.toFixed(1) + 'h';
        if (fteCell) fteCell.textContent = ftePct.toFixed(2) + '%';
    });

    // Calculate global stats (over ALL processes backlog volumes and routines)
    state.processes.forEach(proc => {
        const isTempoFrequencia = proc.qtdExecucao !== null && proc.qtdExecucao !== '' && parseFloat(proc.qtdExecucao) > 0;
        const minutes = proc.minutos || 0;
        const isStopped = proc.reviewStatus === 'Parar';

        const respParams = getResponsibleParams(proc.responsavel);
        const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);

        let totalHoursRow = 0;
        if (!isStopped) {
            if (isTempoFrequencia) {
                const qtdExec = parseFloat(proc.qtdExecucao) || 0;
                const dUteis = Math.max(1, respParams.diasUteis || state.params.diasUteis || 21);
                totalHoursRow = (qtdExec * minutes) / 60 / dUteis;
            } else {
                const hasBacklog = proc.backlogVolume !== undefined && proc.backlogVolume !== '';
                const backlogVol = hasBacklog ? parseFloat(proc.backlogVolume) : 0;
                totalHoursRow = (backlogVol * minutes) / 60;
            }
        }

        const ftePct = pHorasRealDia > 0 ? (totalHoursRow / pHorasRealDia) * 100 : 0;

        totalHoursAccum += totalHoursRow;
        totalFtePctAccum += ftePct;
    });

    const totalFteDecAccum = totalFtePctAccum / 100;

    // Render Balancing Totals
    document.getElementById('balancing-total-hours').textContent = totalHoursAccum.toFixed(1) + 'h';
    document.getElementById('balancing-total-fte-pct').textContent = totalFtePctAccum.toFixed(2) + '%';

    const rowTotalFiltered = document.getElementById('balancing-row-total-filtered');
    if (filterValue !== 'all') {
        rowTotalFiltered.style.display = 'table-row';
        document.getElementById('balancing-total-hours-filtered').textContent = filteredHoursAccum.toFixed(1) + 'h';
        document.getElementById('balancing-total-fte-pct-filtered').textContent = filteredFtePctAccum.toFixed(2) + '%';
    } else {
        rowTotalFiltered.style.display = 'none';
    }

    // Update Balancing Top Widgets
    document.getElementById('widget-backlog-hours').textContent = totalHoursAccum.toFixed(1) + 'h';
    
    const filterRespBalancing = document.getElementById('filter-responsavel-balancing') ? document.getElementById('filter-responsavel-balancing').value : 'all';
    const targetBalancingProcesses = state.processes.filter(p => {
        const areaMatch = filterValue === 'all' || p.area === filterValue;
        const respMatch = matchesRespFilter(p, filterRespBalancing);
        return areaMatch && respMatch;
    });

    let pendingTimeCountBalancing = 0;
    targetBalancingProcesses.forEach(proc => {
        if (proc.reviewStatus === 'Parar') return;
        const isUnfilled = proc.minutos === null || proc.minutos === '' || proc.minutos === undefined || parseFloat(proc.minutos) <= 0;
        if (isUnfilled) {
            pendingTimeCountBalancing++;
        }
    });

    const elBacklogFte = document.getElementById('widget-backlog-fte');
    const elBacklogFteSub = document.getElementById('widget-backlog-fte-sub');
    if (elBacklogFte) {
        if (pendingTimeCountBalancing > 0) {
            elBacklogFte.innerHTML = `<span style="font-size: 1.15rem; color: #f59e0b; font-weight: 700;">${t('kpi_under_construction', 'Em construção')}</span>`;
            if (elBacklogFteSub) {
                elBacklogFteSub.textContent = `${pendingTimeCountBalancing} ${t('kpi_without_time', 'atividade(s) sem tempo')}`;
                elBacklogFteSub.style.color = '#f59e0b';
            }
        } else {
            elBacklogFte.textContent = totalFteDecAccum.toFixed(2);
            if (elBacklogFteSub) {
                elBacklogFteSub.textContent = t('kpi_resources_needed', 'Recursos necessários');
                elBacklogFteSub.style.color = '';
            }
        }
    }

    // Update Área Allocations Side Panel
    renderAreaAllocations();
}

function renderAreaAllocations() {
    const listContainer = document.getElementById('area-allocations-list');
    if (!listContainer) return;
    
    const areas = ['Backoffice', 'Governança', 'Seguros/N2', 'Eficiência Operacional', ...state.customAreas];
    
    const horasDia = state.params.horasDia;
    const absenteismo = state.params.absenteismo / 100;
    const horasRealDia = horasDia * (1 - absenteismo);
    const diasUteis = state.params.diasUteis;
    
    // Check if we need to do a full rebuild or if we can just update in place
    const existingCards = listContainer.querySelectorAll('.area-alloc-card');
    const existingAreaNames = Array.from(existingCards).map(c => c.dataset.area);
    const needsFullRebuild = areas.length !== existingAreaNames.length || !areas.every((a, i) => a === existingAreaNames[i]);
    
    if (needsFullRebuild) {
        listContainer.innerHTML = '';
    }
    
    areas.forEach(areaName => {
        let areaDailyHours = 0;
        
        state.processes.forEach(proc => {
            if (proc.area !== areaName) return;
            if (proc.reviewStatus === 'Parar') return;
            
            const isTempoFrequencia = proc.qtdExecucao !== null && proc.qtdExecucao !== '' && parseFloat(proc.qtdExecucao) > 0;
            const minutes = proc.minutos || 0;
            
            if (isTempoFrequencia) {
                const qtdExec = parseFloat(proc.qtdExecucao) || 0;
                areaDailyHours += (qtdExec * minutes) / 60 / Math.max(1, diasUteis);
            } else {
                const hasBacklog = proc.backlogVolume !== undefined && proc.backlogVolume !== '';
                const backlogVol = hasBacklog ? parseFloat(proc.backlogVolume) : 0;
                areaDailyHours += (backlogVol * minutes) / 60;
            }
        });
        
        const requiredFte = horasRealDia > 0 ? (areaDailyHours / horasRealDia) : 0;
        
        const allocatedNum = (state.responsaveis || []).filter(r => r.area === areaName).length;
        
        let statusHtml = '';
        if (allocatedNum === 0) {
            if (requiredFte > 0) {
                statusHtml = `<span class="badge" style="margin-left: 0; background: rgba(244, 63, 94, 0.15); border: 1px solid #f43f5e; color: #f43f5e; box-shadow: none;">${t('status_inferior', 'Inferior')}</span>`;
            } else {
                statusHtml = `<span class="badge" style="margin-left: 0; background: rgba(14, 165, 233, 0.15); border: 1px solid #0ea5e9; color: #0ea5e9; box-shadow: none;">${t('status_equivalent', 'Equivalente')}</span>`;
            }
        } else {
            const diff = allocatedNum - requiredFte;
            if (Math.abs(diff) < 0.05) {
                statusHtml = `<span class="badge" style="margin-left: 0; background: rgba(14, 165, 233, 0.15); border: 1px solid #0ea5e9; color: #0ea5e9; box-shadow: none;">${t('status_equivalent', 'Equivalente')}</span>`;
            } else if (diff > 0) {
                statusHtml = `<span class="badge" style="margin-left: 0; background: rgba(16, 185, 129, 0.15); border: 1px solid #10b981; color: #10b981; box-shadow: none;">${t('status_superior', 'Superior')}</span>`;
            } else {
                statusHtml = `<span class="badge" style="margin-left: 0; background: rgba(244, 63, 94, 0.15); border: 1px solid #f43f5e; color: #f43f5e; box-shadow: none;">${t('status_inferior', 'Inferior')}</span>`;
            }
        }
        
        if (!needsFullRebuild) {
            // Update in place to preserve input focus
            const card = listContainer.querySelector(`.area-alloc-card[data-area="${areaName}"]`);
            if (card) {
                const header = card.querySelector('.area-alloc-header');
                if (header) {
                    header.innerHTML = `<span class="area-alloc-name">${escapeHtml(areaName)}</span> ${statusHtml}`;
                }
                const statVal = card.querySelector('.area-alloc-stat span');
                if (statVal) {
                    statVal.textContent = requiredFte.toFixed(2);
                }
                const allocValDiv = card.querySelector('.area-allocation-value');
                if (allocValDiv) {
                    allocValDiv.textContent = allocatedNum;
                }
            }
        } else {
            // Create new card
            const card = document.createElement('div');
            card.className = 'area-alloc-card';
            card.dataset.area = areaName;
            
            card.innerHTML = `
                <div class="area-alloc-header">
                    <span class="area-alloc-name">${escapeHtml(areaName)}</span>
                    ${statusHtml}
                </div>
                <div class="area-alloc-body">
                    <div class="area-alloc-stat">
                        ${t('lbl_fte_needed', 'FTE Requerido:')} <span>${requiredFte.toFixed(2)}</span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 0.5rem;">
                        <span style="font-size: 0.75rem; color: var(--text-secondary);">${t('lbl_allocated', 'Alocado:')}</span>
                        <div class="area-allocation-value" style="padding: 0.2rem 0.6rem; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 4px; font-weight: 500; font-size: 0.9rem; min-width: 40px; text-align: center;">
                            ${allocatedNum}
                        </div>
                    </div>
                </div>
            `;
            
            listContainer.appendChild(card);
        }
    });
}

// ============================================================
// MODAL NOVA ATIVIDADE MANAGEMENT
// ============================================================
function openAddActivityModal() {
    if (!verificarPermissao('OPERADOR')) {
        alert('Acesso negado: Perfil OPERADOR necessário.');
        return;
    }
    if (currentUser.perfil === 'OPERADOR' && !currentUser.assignedTeam) {
        alert('Acesso negado: Seu usuário não possui uma equipe vinculada para cadastrar novas atividades.');
        return;
    }

    const modal = document.getElementById('modal-add-activity');
    if (!modal) {
        addNewProcess();
        return;
    }

    // Reset inputs
    const nameInput = document.getElementById('modal-add-name');
    const areaSelect = document.getElementById('modal-add-area');
    const respSelect = document.getElementById('modal-add-resp');
    const productInput = document.getElementById('modal-add-product');
    const rpaCheckbox = document.getElementById('modal-add-rpa');
    const rpaContainer = document.getElementById('modal-add-rpa-container');

    if (nameInput) nameInput.value = '';
    if (productInput) productInput.value = '';
    if (rpaCheckbox) rpaCheckbox.checked = false;

    // Handle RPA visibility for Hispana
    if (rpaContainer) {
        rpaContainer.style.display = (currentCountry === 'HISPANA') ? 'none' : 'flex';
    }

    // Populate Area dropdown
    if (areaSelect) {
        areaSelect.innerHTML = '';
        let availableTeams = [...(state.teams || [])];
        
        if (currentUser.perfil === 'OPERADOR' && currentUser.assignedTeam) {
            areaSelect.innerHTML = `<option value="${escapeHtml(currentUser.assignedTeam)}" selected>${escapeHtml(currentUser.assignedTeam)}</option>`;
            areaSelect.disabled = true;
        } else {
            areaSelect.disabled = false;
            let optionsHtml = `<option value="" disabled selected>-- ${t('modal_ph_select_area', 'Selecione a área...')} --</option>`;
            availableTeams.forEach(team => {
                optionsHtml += `<option value="${escapeHtml(team)}">${escapeHtml(team)}</option>`;
            });
            areaSelect.innerHTML = optionsHtml;
            areaSelect.value = '';
        }
    }

    // Populate Responsáveis based on selected Area
    handleModalAreaChange();

    modal.style.display = 'flex';
    if (nameInput) {
        setTimeout(() => nameInput.focus(), 60);
    }
}

function closeAddActivityModal() {
    const modal = document.getElementById('modal-add-activity');
    if (modal) {
        modal.style.display = 'none';
    }
}

function handleModalAreaChange() {
    const areaSelect = document.getElementById('modal-add-area');
    const respSelect = document.getElementById('modal-add-resp');
    if (!areaSelect || !respSelect) return;

    const selectedArea = areaSelect.value;
    respSelect.innerHTML = `<option value="">-- ${t('modal_ph_select_resp', 'Selecione o responsável...')} --</option>`;

    if (!selectedArea) return;

    const names = typeof getResponsaveisForArea === 'function'
        ? getResponsaveisForArea(selectedArea)
        : [];

    names.forEach(name => {
        respSelect.innerHTML += `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`;
    });
}

function submitAddActivityModal() {
    if (!verificarPermissao('OPERADOR')) {
        alert('Acesso negado: Perfil OPERADOR necessário.');
        return;
    }

    const nameInput = document.getElementById('modal-add-name');
    const areaSelect = document.getElementById('modal-add-area');
    const respSelect = document.getElementById('modal-add-resp');
    const productInput = document.getElementById('modal-add-product');
    const rpaCheckbox = document.getElementById('modal-add-rpa');

    const name = (nameInput ? nameInput.value : '').trim();
    if (!name) {
        alert(t('val_activity_name_required', 'Por favor, informe o nome da atividade.'));
        if (nameInput) nameInput.focus();
        return;
    }

    let area = (areaSelect ? areaSelect.value : '').trim();
    if (currentUser.perfil === 'OPERADOR' && currentUser.assignedTeam) {
        area = currentUser.assignedTeam;
    }
    if (!area) {
        alert(t('val_area_required', 'Por favor, selecione uma equipe / área.'));
        if (areaSelect) areaSelect.focus();
        return;
    }

    const resp = (respSelect ? respSelect.value : '').trim();
    const product = (productInput ? productInput.value : '').trim();
    const isRpa = (currentCountry !== 'HISPANA' && rpaCheckbox) ? !!rpaCheckbox.checked : false;

    const newId = 'proc-' + Date.now();
    const newProcess = {
        id: newId,
        name: name,
        area: area || 'Outros / Sem Equipe',
        responsavel: resp,
        responsaveis: resp ? [resp] : [],
        produto: product,
        isRpa: isRpa,
        volume: '',
        minutos: 0,
        qtdExecucao: '',
        backlogVolume: '',
        allocatedResource: '',
        reviewStatus: 'Manter'
    };

    if (!Array.isArray(state.processes)) {
        state.processes = [];
    }
    state.processes.push(newProcess);

    if (typeof expandedCadastrosTableTeams !== 'undefined') {
        expandedCadastrosTableTeams[area || 'Outros / Sem Equipe'] = true;
    }

    saveState();
    closeAddActivityModal();

    renderCadastrosView();
    renderTable();
    renderBalancingTable();
    renderReviewTable();
    if (typeof renderAutomationsView === 'function') {
        renderAutomationsView();
    }

    showToast(`✅ ${t('toast_activity_added', 'Atividade adicionada com sucesso!')}`, 'success', 3500);
}

// NEW PROCESS MANAGEMENT (FALLBACK)
function addNewProcess() {
    if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR necessário.'); return; }
    if (currentUser.perfil === 'OPERADOR' && !currentUser.assignedTeam) {
        alert('Acesso negado: Seu usuário não possui uma equipe vinculada para cadastrar novas atividades.');
        return;
    }
    const newId = 'proc-' + Date.now();
    let defaultArea = state.teams.length > 0 ? state.teams[0] : '';
    if (currentUser.perfil === 'OPERADOR') {
        defaultArea = currentUser.assignedTeam;
    }
    
    state.processes.push({
        id: newId,
        name: `Nova Atividade ${state.processes.length + 1}`,
        area: defaultArea,
        responsavel: '',
        produto: '',
        isRpa: false,
        volume: '',
        minutos: 0,
        qtdExecucao: '',
        backlogVolume: '',
        allocatedResource: '',
        reviewStatus: 'Manter'
    });
    if (typeof expandedCadastrosTableTeams !== 'undefined') {
        expandedCadastrosTableTeams[defaultArea || 'Outros / Sem Equipe'] = true;
    }
    saveState();
    
    renderCadastrosView();
    renderTable();
    renderBalancingTable();
    renderReviewTable();
}

function deleteProcess(id) {
    if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Perfil ADMIN necessário.'); return; }
    state.processes = state.processes.filter(p => p.id !== id);
    renderTable();
    renderBalancingTable();
}

function duplicateProcess(proc) {
    if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR necessário.'); return; }
    if (!podeEditarArea(proc.area)) {
        alert('Acesso negado: você só pode duplicar atividades da sua própria equipe.');
        return;
    }
    const newId = 'proc-' + Date.now() + '-' + Math.floor(Math.random() * 100);
    state.processes.push({
        id: newId,
        name: `${proc.name} (Cópia)`,
        area: proc.area,
        responsavel: proc.responsavel || '',
        produto: proc.produto || '',
        isRpa: proc.isRpa || false,
        volume: proc.volume,
        minutos: proc.minutos,
        qtdExecucao: proc.qtdExecucao,
        backlogVolume: proc.backlogVolume,
        allocatedResource: proc.allocatedResource || '',
        reviewStatus: proc.reviewStatus || 'Manter'
    });
    renderTable();
    renderBalancingTable();
}

function loadExampleData() {
    if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Perfil ADMIN necessário.'); return; }
    state.processes = JSON.parse(JSON.stringify(EXAMPLE_PROCESSES));
    state.params = {
        horasDia: 8.0,
        absenteismo: 20,
        diasUteis: 21,
        teamSize: 5.0
    };
    state.customAreas = [];
    state.teams = ['Backoffice', 'Governança', 'Seguros/N2', 'Eficiência Operacional'];
    state.teamHierarchy = {
        'Backoffice': { gerencia: 'Conciliação', diretoria: 'Operações' },
        'Governança': { gerencia: 'Suporte Operacional', diretoria: 'Operações' },
        'Seguros/N2': { gerencia: 'Atendimento', diretoria: 'Operações' },
        'Eficiência Operacional': { gerencia: 'Suporte Operacional', diretoria: 'Operações' }
    };
    
    const uniqueResps = [...new Set(state.processes.map(p => p.responsavel || '').filter(r => r.trim() !== ''))].sort();
    state.responsaveis = uniqueResps.map(r => {
        const procWithResp = state.processes.find(p => p.responsavel === r);
        const inheritedArea = procWithResp ? procWithResp.area : '';
        return { name: r, area: inheritedArea, horasDia: null, absenteismo: null, diasUteis: null };
    });
    
    const elInputHoras = document.getElementById('input-horas-dia');
    if (elInputHoras) elInputHoras.value = 8.0;
    const elInputAbs = document.getElementById('input-absenteismo');
    if (elInputAbs) elInputAbs.value = 20;
    const elInputDias = document.getElementById('input-dias-uteis');
    if (elInputDias) elInputDias.value = 21;
    const elInputTeam = document.getElementById('input-team-size');
    if (elInputTeam) elInputTeam.value = 5.0;
    document.getElementById('filter-area').value = 'all';
    document.getElementById('filter-area-balancing').value = 'all';
    document.getElementById('filter-area-review').value = 'all';
    document.getElementById('filter-responsavel').value = 'all';
    document.getElementById('filter-responsavel-balancing').value = 'all';
    document.getElementById('filter-responsavel-review').value = 'all';

    renderAreaFilterOptions();
    renderResponsavelFilterOptions();
    renderTable();
    renderBalancingTable();
}

function resetSimulator() {
    if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Perfil ADMIN necessário.'); return; }
    state.processes = [];
    document.getElementById('filter-area').value = 'all';
    document.getElementById('filter-area-balancing').value = 'all';
    document.getElementById('filter-area-review').value = 'all';
    document.getElementById('filter-responsavel').value = 'all';
    document.getElementById('filter-responsavel-balancing').value = 'all';
    document.getElementById('filter-responsavel-review').value = 'all';
    
    renderAreaFilterOptions();
    renderResponsavelFilterOptions();
    renderTable();
    renderBalancingTable();
}

// CHART RENDER ENGINE (Grouped by Área or Process based on filter selection)
function renderCharts(totalFteRequired) {
    const isDark = document.body.classList.contains('dark-theme');
    
    const style = getComputedStyle(document.body);
    const textColor = style.getPropertyValue('--text-secondary').trim();
    const gridColor = style.getPropertyValue('--border-color').trim();
    const primaryColor = style.getPropertyValue('--color-primary').trim();
    const successColor = style.getPropertyValue('--color-success').trim();

    // 1. Doughnut Chart (Aggregated by Área or by Process)
    const pieCanvas = document.getElementById('chart-pie');
    if (!pieCanvas) return;

    const filterValue = document.getElementById('filter-area').value;
    const chartTitleElement = document.getElementById('chart-pie-title');

    const areaMap = {};
    const processMap = {};
    const horasRealDia = state.params.horasDia * (1 - state.params.absenteismo / 100);
    const horasTrabalhoMes = horasRealDia * state.params.diasUteis;

    // Filter processes list based on active area selection
    const filteredList = filterValue === 'all' 
        ? state.processes 
        : state.processes.filter(p => p.area === filterValue);

    filteredList.forEach(p => {
        if (p.reviewStatus === 'Parar') return;
        const hasVolume = p.volume !== null && p.volume !== '';
        const multiplier = hasVolume ? parseFloat(p.volume) : (p.qtdExecucao !== null && p.qtdExecucao !== '' ? parseFloat(p.qtdExecucao) : 0);
        const minutes = p.minutos !== null && p.minutos !== '' ? parseFloat(p.minutos) : 0;
        
        const totalHours = (multiplier * minutes) / 60;
        const fte = horasTrabalhoMes > 0 ? (totalHours / horasTrabalhoMes) : 0;

        if (filterValue === 'all') {
            const areaName = p.area || 'Outras';
            if (!areaMap[areaName]) {
                areaMap[areaName] = 0;
            }
            areaMap[areaName] += fte;
        } else {
            const procName = p.name || 'Sem nome';
            if (!processMap[procName]) {
                processMap[procName] = 0;
            }
            processMap[procName] += fte;
        }
    });

    let pieLabels = [];
    let pieData = [];

    if (filterValue === 'all') {
        pieLabels = Object.keys(areaMap).filter(k => areaMap[k] > 0);
        pieData = pieLabels.map(k => parseFloat(areaMap[k].toFixed(2)));
        if (chartTitleElement) {
            chartTitleElement.innerHTML = '<i class="fa-solid fa-chart-pie"></i> Distribuição de FTE por Área';
        }
    } else {
        pieLabels = Object.keys(processMap).filter(k => processMap[k] > 0);
        pieData = pieLabels.map(k => parseFloat(processMap[k].toFixed(2)));
        if (chartTitleElement) {
            chartTitleElement.innerHTML = `<i class="fa-solid fa-chart-pie"></i> Distribuição de FTE em ${filterValue}`;
        }
    }

    const chartColors = [
        '#eb5c27', '#e55f91', '#043e26', '#10b981', '#f59e0b', 
        '#6366f1', '#0ea5e9', '#ec4899', '#14b8a6', '#84cc16'
    ];

    if (pieChartInstance) {
        pieChartInstance.destroy();
    }

    if (pieData.length === 0) {
        pieChartInstance = new Chart(pieCanvas, {
            type: 'doughnut',
            data: {
                labels: ['Nenhuma Área com dados'],
                datasets: [{
                    data: [1],
                    backgroundColor: [isDark ? '#081e13' : '#cbd5e1'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: true, position: 'bottom', labels: { color: textColor } },
                    tooltip: { enabled: false }
                }
            }
        });
    } else {
        pieChartInstance = new Chart(pieCanvas, {
            type: 'doughnut',
            data: {
                labels: pieLabels,
                datasets: [{
                    data: pieData,
                    backgroundColor: chartColors.slice(0, pieData.length),
                    borderColor: isDark ? '#081e13' : '#ffffff',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true,
                        position: 'bottom',
                        labels: {
                            color: textColor,
                            font: { family: 'Outfit', size: 11 },
                            boxWidth: 12
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                return ` ${context.label}: ${context.raw.toFixed(2)} FTE`;
                            }
                        }
                    }
                },
                cutout: '60%'
            }
        });
    }

    // 2. Bar Chart (Capacity vs Demand)
    const barCanvas = document.getElementById('chart-bar');
    const chartBarTitle = document.getElementById('chart-bar-title');
    if (!barCanvas) return;

    if (barChartInstance) {
        barChartInstance.destroy();
    }

    let availableFte = state.params.teamSize;
    let capacityLabel = 'Capacidade Global';
    let demandLabel = 'Demanda Requerida';

    if (filterValue && filterValue !== 'all') {
        capacityLabel = `Capacidade (${filterValue})`;
        demandLabel = `Demanda (${filterValue})`;
        if (chartBarTitle) {
            chartBarTitle.innerHTML = `<i class="fa-solid fa-chart-bar"></i> Balanço de Capacidade — ${escapeHtml(filterValue)}`;
        }

        const allocatedVal = state.areaAllocations && state.areaAllocations[filterValue] !== undefined && state.areaAllocations[filterValue] !== '' ? parseFloat(state.areaAllocations[filterValue]) : 0;
        const teamMembersCount = (state.responsaveis || []).filter(r => (typeof r === 'object' && r && r.area === filterValue)).length;

        if (allocatedVal > 0) {
            availableFte = allocatedVal;
        } else if (teamMembersCount > 0) {
            availableFte = teamMembersCount;
        }
    } else {
        if (chartBarTitle) {
            chartBarTitle.innerHTML = '<i class="fa-solid fa-chart-bar"></i> Balanço de Capacidade (FTE)';
        }
    }

    barChartInstance = new Chart(barCanvas, {
        type: 'bar',
        data: {
            labels: [capacityLabel, demandLabel],
            datasets: [{
                label: 'FTEs',
                data: [availableFte, totalFteRequired],
                backgroundColor: [
                    successColor,
                    totalFteRequired > availableFte ? '#f43f5e' : primaryColor
                ],
                borderRadius: 6,
                borderWidth: 0,
                barThickness: 32
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return ` ${context.dataset.label}: ${context.raw.toFixed(2)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: {
                        color: textColor,
                        font: { family: 'Outfit', size: 12, weight: '600' }
                    }
                },
                y: {
                    grid: { color: gridColor },
                    ticks: {
                        color: textColor,
                        font: { family: 'Outfit' }
                    },
                    suggestedMax: Math.max(availableFte, totalFteRequired) * 1.2
                }
            }
        }
    });
}

function updateChartsTheme() {
    const isLight = document.body.classList.contains('light-theme');
    const style = getComputedStyle(document.body);
    const textColor = isLight ? '#1e293b' : (style.getPropertyValue('--text-primary').trim() || '#f8fafc');
    const mutedColor = isLight ? '#64748b' : (style.getPropertyValue('--text-secondary').trim() || '#92ab9e');
    const gridColor = isLight ? 'rgba(0, 0, 0, 0.08)' : (style.getPropertyValue('--border-color').trim() || 'rgba(255, 255, 255, 0.06)');

    [pieChartInstance, barChartInstance].forEach(chart => {
        if (!chart) return;
        if (chart.options?.plugins?.legend?.labels) chart.options.plugins.legend.labels.color = textColor;
        if (chart.options?.scales?.x) chart.options.scales.x.ticks.color = mutedColor;
        if (chart.options?.scales?.y) {
            chart.options.scales.y.ticks.color = mutedColor;
            if (chart.options.scales.y.grid) chart.options.scales.y.grid.color = gridColor;
        }
        if (chart.options?.scales?.y1) {
            if (chart.options.scales.y1.ticks) chart.options.scales.y1.ticks.color = mutedColor;
            if (chart.options.scales.y1.grid) chart.options.scales.y1.grid.color = gridColor;
        }
        chart.update();
    });

    [typeof diagChartComposicao !== 'undefined' ? diagChartComposicao : null,
     typeof diagChartHistorico !== 'undefined' ? diagChartHistorico : null,
     typeof diagChartEfetividade !== 'undefined' ? diagChartEfetividade : null,
     typeof diagChartTopMotivos !== 'undefined' ? diagChartTopMotivos : null,
     typeof diagChartEfetBarras !== 'undefined' ? diagChartEfetBarras : null,
     typeof diagChartAtraso !== 'undefined' ? diagChartAtraso : null,
     typeof historyChartInstance !== 'undefined' ? historyChartInstance : null].forEach(chart => {
        if (!chart) return;
        if (chart.options?.plugins?.legend?.labels) chart.options.plugins.legend.labels.color = textColor;
        if (chart.options?.scales?.x) {
            if (chart.options.scales.x.ticks) chart.options.scales.x.ticks.color = mutedColor;
            if (chart.options.scales.x.grid) chart.options.scales.x.grid.color = gridColor;
        }
        if (chart.options?.scales?.y) {
            if (chart.options.scales.y.ticks) chart.options.scales.y.ticks.color = mutedColor;
            if (chart.options.scales.y.grid) chart.options.scales.y.grid.color = gridColor;
        }
        if (chart.options?.scales?.y1) {
            if (chart.options.scales.y1.ticks) chart.options.scales.y1.ticks.color = mutedColor;
            if (chart.options.scales.y1.grid) chart.options.scales.y1.grid.color = gridColor;
        }
        chart.update();
    });
}

// EXPORT TO CSV (Excel Compatible - Exports active tab content)
function exportToCSV() {
    const activeMenuItem = document.querySelector('.sidebar-menu .menu-item.active');
    const activeTab = activeMenuItem ? activeMenuItem.dataset.view : 'dashboard';

    if (activeTab === 'history') {
        if (!state.history || state.history.length === 0) {
            alert("Não há registros de histórico ou snapshots salvos para exportar.");
            return;
        }

        let csvContent = "data:text/csv;charset=utf-8,\uFEFF"; // Add BOM for Excel Portuguese encoding
        csvContent += "RELATORIO DE HISTORICO DE DEMANDAS E VOLUMES MENSAIS\n";
        csvContent += "MES / SNAPSHOT;PROCESSO / ATIVIDADE;AREA RESPONSAVEL;RESPONSAVEL;VOLUME MES\n";

        state.history.forEach(snap => {
            const monthFormatted = typeof formatMonth === 'function' ? formatMonth(snap.month) : snap.month;
            (snap.data || []).forEach(item => {
                const name = `"${(item.name || '').replace(/"/g, '""')}"`;
                const area = `"${(item.area || 'Sem Equipe').replace(/"/g, '""')}"`;
                const resp = `"${(item.responsavel || 'Sem Responsável').replace(/"/g, '""')}"`;
                const vol = item.volume !== undefined && item.volume !== null ? item.volume : 0;
                csvContent += `"${monthFormatted}";${name};${area};${resp};${vol}\n`;
            });
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `Capacity_FTE_Historico_${new Date().toISOString().slice(0,10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
    }

    if (state.processes.length === 0) {
        alert("Não há dados para exportar.");
        return;
    }

    let csvContent = "data:text/csv;charset=utf-8,\uFEFF"; // Add BOM for Excel Portuguese encoding
    
    // Global parameters
    const horasRealDia = state.params.horasDia * (1 - state.params.absenteismo / 100);
    const horasTrabalhoMes = horasRealDia * state.params.diasUteis;
    const diasUteis = state.params.diasUteis;

    csvContent += "PARAMETROS GLOBAIS\n";
    csvContent += `Horas Trabalho / Dia;${state.params.horasDia}\n`;
    csvContent += `Absenteísmo (%);${state.params.absenteismo}%\n`;
    csvContent += `Dias Úteis;${state.params.diasUteis}\n`;
    csvContent += `Horas Trabalho Real / Dia;${horasRealDia.toFixed(2)}\n`;
    csvContent += `Horas Trabalho Mês (1 FTE);${horasTrabalhoMes.toFixed(2)}\n`;
    csvContent += `Tamanho da Equipe (Disponível);${state.params.teamSize}\n\n`;

    if (activeTab === 'dashboard' || activeTab === 'cadastros') {
        csvContent += "RELATORIO DE PROCESSOS E ATIVIDADES\n";
        csvContent += "PROCESSO / ATIVIDADE;AREA RESPONSAVEL;RESPONSAVEL;VOLUME / QTD. MES;TEMPO (MINUTOS);FREQ. EXECUCAO MES;HORAS / MES;FTE (%)\n";

        let totalHours = 0;
        let totalFtePct = 0;

        const filterAreaEl = document.getElementById('filter-area');
        const filterRespEl = document.getElementById('filter-responsavel');
        const filterArea = filterAreaEl ? filterAreaEl.value : 'all';
        const filterResp = filterRespEl ? filterRespEl.value : 'all';

        const processesToExport = state.processes.filter(p => {
            const areaMatch = filterArea === 'all' || p.area === filterArea;
            const respMatch = matchesRespFilter(p, filterResp);
            return areaMatch && respMatch;
        });

        processesToExport.forEach(proc => {
            const isStopped = proc.reviewStatus === 'Parar';
            const hasVolume = proc.volume !== null && proc.volume !== '';
            const multiplier = isStopped ? 0 : (hasVolume ? parseFloat(proc.volume) : (proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? parseFloat(proc.qtdExecucao) : 0));
            const minutes = isStopped ? 0 : (proc.minutos !== null && proc.minutos !== '' ? parseFloat(proc.minutos) : 0);
            
            const totalHoursRow = (multiplier * minutes) / 60;

            const respParams = getResponsibleParams(proc.responsavel);
            const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
            const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
            const ftePct = pHorasTrabalhoMes > 0 ? (totalHoursRow / pHorasTrabalhoMes) * 100 : 0;

            totalHours += totalHoursRow;
            totalFtePct += ftePct;

            const name = `"${(proc.name || '').replace(/"/g, '""')}"`;
            const area = `"${(proc.area || 'Sem Equipe').replace(/"/g, '""')}"`;
            const resp = `"${(proc.responsavel || 'Sem Responsável').replace(/"/g, '""')}"`;
            const vol = proc.volume !== null && proc.volume !== '' ? proc.volume : '""';
            const mins = proc.minutos !== null && proc.minutos !== '' ? proc.minutos : 0;
            const qtd = proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? proc.qtdExecucao : '""';

            csvContent += `${name};${area};${resp};${vol};${mins};${qtd};${totalHoursRow.toFixed(2).replace('.', ',')};${ftePct.toFixed(2).replace('.', ',')}%\n`;
        });

        csvContent += `TOTAL GERAL;;;;;;${totalHours.toFixed(2).replace('.', ',')};${totalFtePct.toFixed(2).replace('.', ',')}%\n`;
    } else {
        csvContent += "RELATORIO DE BALANCEAMENTO DE BACKLOG (DIARIO) - ATIVIDADES\n";
        csvContent += "PROCESSO;AREA RESPONSAVEL;TEMPO UNITARIO (MIN);TIPO ATIVIDADE;VOLUME BACKLOG / DIARIO;TOTAL HORAS REQUERIDAS DIA;FTE REQUERIDO DIA %\n";

        let totalHours = 0;
        let totalFtePct = 0;

        state.processes.forEach(proc => {
            const isTempoFrequencia = proc.qtdExecucao !== null && proc.qtdExecucao !== '' && parseFloat(proc.qtdExecucao) > 0;
            const minutes = proc.minutos || 0;
            
            let totalHoursRow = 0;
            let typeStr = "";
            let volStr = "";

            if (isTempoFrequencia) {
                const qtdExec = parseFloat(proc.qtdExecucao) || 0;
                totalHoursRow = (qtdExec * minutes) / 60 / diasUteis;
                typeStr = "Tempo x Frequencia (Rotina Fixa)";
                volStr = `Rotina (${(qtdExec / diasUteis).toFixed(2)}/dia)`;
            } else {
                const hasBacklog = proc.backlogVolume !== undefined && proc.backlogVolume !== '';
                const backlogVol = hasBacklog ? parseFloat(proc.backlogVolume) : 0;
                totalHoursRow = (backlogVol * minutes) / 60;
                typeStr = "Volume x Tempo (Variavel)";
                volStr = hasBacklog ? proc.backlogVolume : "0";
            }

            const ftePct = horasRealDia > 0 ? (totalHoursRow / horasRealDia) * 100 : 0;

            totalHours += totalHoursRow;
            totalFtePct += ftePct;

            const name = `"${(proc.name || '').replace(/"/g, '""')}"`;
            const area = `"${(proc.area || '').replace(/"/g, '""')}"`;
            const mins = proc.minutos !== '' ? proc.minutos : 0;

            csvContent += `${name};${area};${mins};${typeStr};${volStr};${totalHoursRow.toFixed(2).replace('.', ',')};${ftePct.toFixed(2).replace('.', ',')}%\n`;
        });

        csvContent += `TOTAL GERAL;;;;;${totalHours.toFixed(2).replace('.', ',')};${totalFtePct.toFixed(2).replace('.', ',')}%\n\n`;

        // SECOND SECTION: AREA ALLOCATIONS
        csvContent += "BALANCEAMENTO DE CAPACIDADE POR EQUIPE / AREA\n";
        csvContent += "AREA / EQUIPE;FTE REQUERIDO DIARIO;RECURSO ALOCADO (FTE);STATUS CAPACIDADE\n";

        const areasList = ['Backoffice', 'Governança', 'Seguros/N2', 'Eficiência Operacional', ...state.customAreas];
        let sumRequiredFte = 0;
        let sumAllocatedFte = 0;

        areasList.forEach(areaName => {
            let areaDailyHours = 0;
            state.processes.forEach(proc => {
                if (proc.area !== areaName) return;
                const isTempoFrequencia = proc.qtdExecucao !== null && proc.qtdExecucao !== '' && parseFloat(proc.qtdExecucao) > 0;
                const minutes = proc.minutos || 0;
                
                if (isTempoFrequencia) {
                    const qtdExec = parseFloat(proc.qtdExecucao) || 0;
                    areaDailyHours += (qtdExec * minutes) / 60 / diasUteis;
                } else {
                    const hasBacklog = proc.backlogVolume !== undefined && proc.backlogVolume !== '';
                    const backlogVol = hasBacklog ? parseFloat(proc.backlogVolume) : 0;
                    areaDailyHours += (backlogVol * minutes) / 60;
                }
            });

            const requiredFte = horasRealDia > 0 ? (areaDailyHours / horasRealDia) : 0;
            const allocatedVal = state.areaAllocations[areaName] !== undefined && state.areaAllocations[areaName] !== '' ? parseFloat(state.areaAllocations[areaName]) : 0;

            let statusStr = "";
            if (allocatedVal === 0) {
                statusStr = requiredFte > 0 ? "Inferior" : "Equivalente";
            } else {
                const diff = allocatedVal - requiredFte;
                if (Math.abs(diff) < 0.05) {
                    statusStr = "Equivalente";
                } else if (diff > 0) {
                    statusStr = "Superior";
                } else {
                    statusStr = "Inferior";
                }
            }

            sumRequiredFte += requiredFte;
            sumAllocatedFte += allocatedVal;

            csvContent += `"${areaName.replace(/"/g, '""')}";${requiredFte.toFixed(2).replace('.', ',')};${allocatedVal.toFixed(2).replace('.', ',')};${statusStr}\n`;
        });

        csvContent += `TOTAL GERAL;${sumRequiredFte.toFixed(2).replace('.', ',')};${sumAllocatedFte.toFixed(2).replace('.', ',')};\n`;
    }

    // Trigger download
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Capacity_FTE_${activeTab === 'dashboard' ? 'Report' : 'Backlog'}_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// HELPER: HTML ESCAPE
function escapeHtml(str) {
    if (!str) return '';
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// DYNAMICALLY RENDER THE FILTER OPTIONS FOR AREAS (ALL TABLES)
function renderAreaFilterOptions() {
    const filterSelect = document.getElementById('filter-area');
    const filterSelectBalancing = document.getElementById('filter-area-balancing');
    const filterSelectReview = document.getElementById('filter-area-review');
    const globalFilterArea = document.getElementById('global-filter-area');
    if (!filterSelect || !filterSelectBalancing || !filterSelectReview) return;
    
    const currentValue = filterSelect.value;
    const currentValueBalancing = filterSelectBalancing.value;
    const currentValueReview = filterSelectReview.value;
    const currentValueGlobal = globalFilterArea ? globalFilterArea.value : 'all';
    
    const optionsHtml = `<option value="all">${t('opt_all_areas', 'Todas as Áreas')}</option>` +
        (state.teams || []).map(area =>
            `<option value="${escapeHtml(area)}">${escapeHtml(area)}</option>`
        ).join('');
        
    filterSelect.innerHTML = optionsHtml;
    filterSelectBalancing.innerHTML = optionsHtml;
    filterSelectReview.innerHTML = optionsHtml;
    if (globalFilterArea) globalFilterArea.innerHTML = optionsHtml;
    
    const allAreas = state.teams || [];
    
    if (allAreas.includes(currentValue)) {
        filterSelect.value = currentValue;
    } else {
        filterSelect.value = 'all';
    }
    
    if (allAreas.includes(currentValueBalancing)) {
        filterSelectBalancing.value = currentValueBalancing;
    } else {
        filterSelectBalancing.value = 'all';
    }

    if (allAreas.includes(currentValueReview)) {
        filterSelectReview.value = currentValueReview;
    } else {
        filterSelectReview.value = 'all';
    }

    if (globalFilterArea) {
        if (allAreas.includes(currentValueGlobal)) {
            globalFilterArea.value = currentValueGlobal;
        } else {
            globalFilterArea.value = 'all';
        }
    }
}

// RENDER THE ACTIVITIES REVIEW TABLE (NEW TAB)
function renderReviewTable() {
    const tableBody = document.getElementById('review-table-body');
    const emptyState = document.getElementById('review-empty-state');
    const filterValue = document.getElementById('filter-area-review').value;
    const respFilter = document.getElementById('filter-responsavel-review').value;

    if (!tableBody) return;
    tableBody.innerHTML = '';

    const filteredProcesses = state.processes.filter(p => {
        const areaMatch = filterValue === 'all' || p.area === filterValue;
        const respMatch = matchesRespFilter(p, respFilter);
        return areaMatch && respMatch;
    });
    filteredProcesses.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

    if (filteredProcesses.length === 0) {
        emptyState.style.display = 'block';
        document.getElementById('review-table').style.display = 'none';
        
        // Zero widgets
        document.getElementById('widget-review-manter').textContent = '0';
        document.getElementById('widget-review-parar').textContent = '0';
        document.getElementById('widget-review-comecar').textContent = '0';
        return;
    }

    emptyState.style.display = 'none';
    document.getElementById('review-table').style.display = 'table';

    // Counts for widgets
    let countManter = 0;
    let countParar = 0;
    let countComecar = 0;

    state.processes.forEach(p => {
        const status = p.reviewStatus || 'Manter';
        if (status === 'Manter') countManter++;
        else if (status === 'Parar') countParar++;
        else if (status === 'Começar') countComecar++;
    });

    document.getElementById('widget-review-manter').textContent = countManter;
    document.getElementById('widget-review-parar').textContent = countParar;
    document.getElementById('widget-review-comecar').textContent = countComecar;

    filteredProcesses.forEach(proc => {
        // Calculate FTE (%) for the row using dynamic capacity per process
        const hasVolume = proc.volume !== null && proc.volume !== '';
        const multiplier = hasVolume ? parseFloat(proc.volume) : (proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? parseFloat(proc.qtdExecucao) : 0);
        const minutes = proc.minutos !== null && proc.minutos !== '' ? parseFloat(proc.minutos) : 0;
        const totalHours = (multiplier * minutes) / 60;
        
        const respParams = getResponsibleParams(proc.responsavel);
        const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
        const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
        const ftePct = pHorasTrabalhoMes > 0 ? (totalHours / pHorasTrabalhoMes) * 100 : 0;

        // Metric Description (read-only)
        let metricDesc = '';
        if (proc.qtdExecucao !== null && proc.qtdExecucao !== '' && parseFloat(proc.qtdExecucao) > 0) {
            metricDesc = `Tempo x Freq: ${proc.minutos}m / ${proc.qtdExecucao}x`;
        } else {
            metricDesc = `Vol x Tempo: ${proc.volume || 0}v / ${proc.minutos}m`;
        }

        // Review Action select box
        const canEditThisArea = podeEditarArea(proc.area);
        const isConsulta = currentUser.perfil === 'CONSULTA';
        const isSelectDisabled = isConsulta || !canEditThisArea;
        const statusOptions = ['Manter', 'Parar', 'Começar'];
        const statusOptionsHtml = statusOptions.map(opt =>
            `<option value="${opt}" ${proc.reviewStatus === opt ? 'selected' : ''}>${opt}</option>`
        ).join('');
        const statusSelectHtml = `<select class="select-review-status" data-id="${proc.id}" data-status="${proc.reviewStatus || 'Manter'}" ${isSelectDisabled ? 'disabled style="opacity: 0.6; pointer-events: none;"' : ''}>${statusOptionsHtml}</select>`;

        const tr = document.createElement('tr');
        if (proc.reviewStatus === 'Parar') {
            tr.className = 'row-review-stopped';
        }

        tr.innerHTML = `
            <td style="font-weight: 600;">
                <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                    <span>${escapeHtml(proc.name)}</span>
                    ${proc.produto ? `<span style="font-size: 0.72rem; padding: 0.15rem 0.45rem; border-radius: 12px; background: rgba(99, 102, 241, 0.12); color: #818cf8; border: 1px solid rgba(99, 102, 241, 0.25); font-weight: 500;"><i class="fa-solid fa-box-open" style="font-size: 0.65rem; margin-right: 0.25rem;"></i>${escapeHtml(proc.produto)}</span>` : ''}
                    ${proc.reviewStatus && proc.reviewStatus !== 'Manter' ? `<span class="badge-review badge-review-${proc.reviewStatus.toLowerCase()}">${proc.reviewStatus}</span>` : ''}
                </div>
            </td>
            <td>
                <span class="badge-area" style="font-size: 0.85rem; padding: 0.25rem 0.5rem; border-radius: 4px; background: rgba(235, 92, 39, 0.08); color: var(--color-primary); border: 1px solid rgba(235, 92, 39, 0.15);">${escapeHtml(proc.area || 'Sem Equipe')}</span>
            </td>
            <td>
                <span style="font-size: 0.9rem; color: var(--text-secondary);">${escapeHtml(proc.responsavel || 'Sem Responsável')}</span>
            </td>
            <td style="color: var(--text-secondary); font-size: 0.85rem;">${metricDesc}</td>
            <td class="admin-only" style="font-weight: 700; color: ${proc.reviewStatus === 'Parar' ? 'var(--text-muted)' : 'var(--text-primary)'};">${proc.reviewStatus === 'Parar' ? '0.00%' : ftePct.toFixed(2) + '%'}</td>
            <td>${statusSelectHtml}</td>
        `;

        const statusSelect = tr.querySelector('.select-review-status');
        if (!isSelectDisabled) {
            statusSelect.addEventListener('change', (e) => {
                if (!podeEditarArea(proc.area)) return;
                const newStatus = e.target.value;
                proc.reviewStatus = newStatus;
                saveState();
                // Re-render and recalculate everything
                renderReviewTable();
            });
        }

        tableBody.appendChild(tr);
    });
}

// HELPER: GET RESPONSÁVEIS FILTERED BY AREA/TEAM
function getResponsaveisForArea(areaName) {
    if (!areaName || areaName === 'all' || areaName === '') {
        const uniqueResps = (state.responsaveis || [])
            .map(r => (typeof r === 'object' && r ? r.name : r))
            .filter(name => name && typeof name === 'string' && name.trim() !== '' && name.trim() !== 'Sem Responsável');
        return [...new Set(uniqueResps)].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
    }
    
    const matched = new Set();
    const targetAreaLower = areaName.toLowerCase().trim();

    // 1. Match from state.responsaveis where r.area === areaName
    (state.responsaveis || []).forEach(r => {
        if (typeof r === 'object' && r && r.name && r.area) {
            if (r.area.toLowerCase().trim() === targetAreaLower) {
                matched.add(r.name.trim());
            }
        }
    });
    
    // 2. Also match from state.processes where proc.area === areaName
    (state.processes || []).forEach(p => {
        if (p && p.area && p.area.toLowerCase().trim() === targetAreaLower) {
            const resps = getProcessResponsaveis(p);
            resps.forEach(r => {
                if (r && r.trim() && r !== 'Sem Responsável') {
                    matched.add(r.trim());
                }
            });
        }
    });
    
    return [...matched].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
}

function updateSingleRespSelect(selectEl, areaValue, preferredVal) {
    if (!selectEl) return;
    const currentVal = (preferredVal !== undefined) ? preferredVal : selectEl.value;
    const names = getResponsaveisForArea(areaValue);
    
    let html = `<option value="all">${t('opt_all_resps', 'Todos os Responsáveis')}${areaValue && areaValue !== 'all' ? ` (${names.length})` : ''}</option>`;
    names.forEach(name => {
        html += `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`;
    });
    selectEl.innerHTML = html;
    
    if (currentVal && currentVal !== 'all' && names.includes(currentVal)) {
        selectEl.value = currentVal;
    } else {
        selectEl.value = 'all';
    }
}

// DYNAMICALLY RENDER THE FILTER OPTIONS FOR OWNER/RESPONSIBLE (ALL TABLES)
function renderResponsavelFilterOptions(targetArea) {
    const filterSelect = document.getElementById('filter-responsavel');
    const filterSelectBalancing = document.getElementById('filter-responsavel-balancing');
    const filterSelectReview = document.getElementById('filter-responsavel-review');
    const globalFilterResp = document.getElementById('global-filter-resp');
    const globalFilterArea = document.getElementById('global-filter-area');
    const filterArea = document.getElementById('filter-area');
    const filterAreaBalancing = document.getElementById('filter-area-balancing');
    const filterAreaReview = document.getElementById('filter-area-review');

    // Use passed targetArea or read from each select/global filter
    const activeAreaDashboard = targetArea !== undefined ? targetArea : (filterArea ? filterArea.value : (globalFilterArea ? globalFilterArea.value : 'all'));
    const activeAreaBalancing = targetArea !== undefined ? targetArea : (filterAreaBalancing ? filterAreaBalancing.value : (globalFilterArea ? globalFilterArea.value : 'all'));
    const activeAreaReview = targetArea !== undefined ? targetArea : (filterAreaReview ? filterAreaReview.value : (globalFilterArea ? globalFilterArea.value : 'all'));
    const activeAreaGlobal = targetArea !== undefined ? targetArea : (globalFilterArea ? globalFilterArea.value : (filterArea ? filterArea.value : 'all'));

    if (filterSelect) updateSingleRespSelect(filterSelect, activeAreaDashboard);
    if (filterSelectBalancing) updateSingleRespSelect(filterSelectBalancing, activeAreaBalancing);
    if (filterSelectReview) updateSingleRespSelect(filterSelectReview, activeAreaReview);
    if (globalFilterResp) updateSingleRespSelect(globalFilterResp, activeAreaGlobal);

    // Also update cadastros filter if exists
    const cadFilterArea = document.getElementById('cadastros-filter-area');
    const cadFilterResp = document.getElementById('cadastros-filter-resp');
    if (cadFilterResp) {
        const cadArea = targetArea !== undefined ? targetArea : (cadFilterArea ? cadFilterArea.value : '');
        const names = getResponsaveisForArea(cadArea);
        const curVal = cadFilterResp.value;
        let html = `<option value="">${t('opt_all_resps', 'Todos os Responsáveis')}</option>`;
        names.forEach(name => {
            html += `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`;
        });
        cadFilterResp.innerHTML = html;
        if (curVal && names.includes(curVal)) {
            cadFilterResp.value = curVal;
        } else {
            cadFilterResp.value = '';
        }
    }
}

// IMPORT PROCESSES FROM EXCEL/CSV SPREADSHEET (SHEETJS)
function importExcelFile(file) {
    if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR necessário.'); return; }
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            
            let importCount = 0;
            const importedProcesses = [];
            const newTeams = new Set(state.teams || []);
            const newRespsMap = new Map(); // name -> area

            // Helper: normalize string for fuzzy keyword comparison
            const normalizeHeaderStr = (str) => {
                if (!str) return '';
                return String(str)
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '') // remove all accents
                    .toLowerCase()
                    .replace(/[^a-z0-9]/g, ' ')      // replace special chars with space
                    .trim();
            };

            // Helper: split multi-responsible strings
            const splitResponsibles = (rawStr) => {
                if (!rawStr) return [];
                return String(rawStr)
                    .split(/[,;\/|]|\s+e\s+/i)
                    .map(s => s.trim())
                    .filter(s => s.length > 0 && s.toLowerCase() !== 'sem responsavel' && s.toLowerCase() !== 'sem responsável');
            };
            
            workbook.SheetNames.forEach(sheetName => {
                const sheet = workbook.Sheets[sheetName];
                const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
                
                if (!rows || rows.length < 2) return;
                
                // 1. Detect actual header row (scores rows 0 to 5 for keyword matches)
                let headerRowIdx = 0;
                let maxHeaderScore = 0;
                const maxScanRows = Math.min(6, rows.length);

                for (let r = 0; r < maxScanRows; r++) {
                    const candidateHeaders = (rows[r] || []).map(h => normalizeHeaderStr(h));
                    let score = 0;
                    candidateHeaders.forEach(h => {
                        if (h.includes('ativid') || h.includes('process') || h.includes('demand') || h.includes('taref') || h.includes('descricao')) score += 3;
                        if (h.includes('respons') || h.includes('recurs') || h.includes('colaborad') || h.includes('execut') || h.includes('dono') || h.includes('owner') || h.includes('focal') || h.includes('analist')) score += 3;
                        if (h.includes('equip') || h.includes('area') || h.includes('time') || h.includes('setor') || h.includes('gerenc')) score += 2;
                        if (h.includes('volum') || h.includes('quant') || h.includes('qtd')) score += 2;
                        if (h.includes('tempo') || h.includes('minut') || h.includes('durac') || h.includes('hora')) score += 2;
                        if (h.includes('produt') || h.includes('item') || h.includes('servic')) score += 1;
                    });
                    if (score > maxHeaderScore) {
                        maxHeaderScore = score;
                        headerRowIdx = r;
                    }
                }

                const rawHeaders = rows[headerRowIdx] || [];
                const headers = rawHeaders.map(h => normalizeHeaderStr(h));
                
                // Sequential column claiming: each finder skips already-claimed columns
                const usedCols = new Set();
                
                const findCol = (matchFn) => {
                    const idx = headers.findIndex((h, i) => !usedCols.has(i) && matchFn(h));
                    if (idx !== -1) usedCols.add(idx);
                    return idx;
                };
                
                // Priority order: Activity first, then Team (which often has compound names like "Equipe / Área Responsável"), then Responsible, etc.
                let activityIdx = findCol(h => h.includes('ativid') || h.includes('nome') || h.includes('process') || h.includes('demand') || h.includes('descric') || h.includes('taref'));
                let teamIdx = findCol(h => h.includes('equip') || h.includes('area') || h.includes('grupo') || h.includes('setor') || h.includes('time') || h.includes('gerenc') || h.includes('diretor'));
                let respIdx = findCol(h => h.includes('respons') || h.includes('recurs') || h.includes('colaborad') || h.includes('execut') || h.includes('dono') || h.includes('owner') || h.includes('analist') || h.includes('focal') || h.includes('membro') || h.includes('integrant') || h.includes('pesso') || h.includes('operad') || h.includes('atendent'));
                let productIdx = findCol(h => h.includes('produt') || h.includes('product') || h.includes('prod') || h.includes('servic') || h.includes('sistem') || h.includes('plataform'));
                let volIdx = findCol(h => h.includes('volum') || h.includes('qtd') || h.includes('quant'));
                let minIdx = findCol(h => h.includes('tempo') || h.includes('minut') || h.includes('durac') || h.includes('tma') || h.includes('lead'));
                let freqIdx = findCol(h => h.includes('freq') || h.includes('execuc') || h.includes('periodic'));
                
                // Positional fallback for unclaimed columns
                if (activityIdx === -1 && !usedCols.has(0) && headers.length > 0) { activityIdx = 0; usedCols.add(0); }
                if (teamIdx === -1 && !usedCols.has(1) && headers.length > 1) { teamIdx = 1; usedCols.add(1); }
                if (respIdx === -1 && !usedCols.has(2) && headers.length > 2) { respIdx = 2; usedCols.add(2); }
                if (productIdx === -1 && !usedCols.has(3) && headers.length > 3) { productIdx = 3; usedCols.add(3); }

                // DIAGNOSTIC: Log detected header mapping
                const diagHeaders = rawHeaders.map((h, idx) => `[${idx}] "${h}"`).join(' | ');
                const diagMapping = `Atividade=${activityIdx}, Equipe=${teamIdx}, Responsável=${respIdx}, Produto=${productIdx}, Volume=${volIdx}, Minutos=${minIdx}, Freq=${freqIdx}`;
                console.log(`[ImportDiag] Sheet: "${sheetName}" | Header Row: ${headerRowIdx} | Headers: ${diagHeaders}`);
                console.log(`[ImportDiag] Column Mapping: ${diagMapping}`);

                // DIAGNOSTIC: Show first 3 data rows for inspection
                const diagSampleRows = [];
                for (let s = headerRowIdx + 1; s < Math.min(headerRowIdx + 4, rows.length); s++) {
                    const sRow = rows[s];
                    if (!sRow) continue;
                    const respVal = respIdx !== -1 && sRow[respIdx] !== undefined ? String(sRow[respIdx]) : '(EMPTY)';
                    const actVal = activityIdx !== -1 && sRow[activityIdx] !== undefined ? String(sRow[activityIdx]) : '(EMPTY)';
                    const teamVal = teamIdx !== -1 && sRow[teamIdx] !== undefined ? String(sRow[teamIdx]) : '(EMPTY)';
                    diagSampleRows.push(`Row ${s}: Atividade="${actVal}" | Equipe="${teamVal}" | Resp="${respVal}"`);
                }
                console.log('[ImportDiag] Sample rows:\n' + diagSampleRows.join('\n'));
                
                for (let i = headerRowIdx + 1; i < rows.length; i++) {
                    const row = rows[i];
                    if (!row || row.length === 0) continue;
                    
                    const activityName = activityIdx !== -1 && row[activityIdx] !== undefined && row[activityIdx] !== null ? String(row[activityIdx]).trim() : '';
                    if (!activityName) continue;
                    
                    const teamName = teamIdx !== -1 && row[teamIdx] !== undefined && row[teamIdx] !== null ? String(row[teamIdx]).trim() : '';
                    const respRaw = respIdx !== -1 && row[respIdx] !== undefined && row[respIdx] !== null ? String(row[respIdx]).trim() : '';
                    const productName = productIdx !== -1 && row[productIdx] !== undefined && row[productIdx] !== null ? String(row[productIdx]).trim() : '';
                    
                    let volumeVal = '';
                    if (volIdx !== -1 && row[volIdx] !== undefined && row[volIdx] !== null && row[volIdx] !== '') {
                        volumeVal = parseFloat(row[volIdx]);
                        if (isNaN(volumeVal)) volumeVal = '';
                    }
                    
                    let minutesVal = 0;
                    if (minIdx !== -1 && row[minIdx] !== undefined && row[minIdx] !== null && row[minIdx] !== '') {
                        minutesVal = parseFloat(row[minIdx]);
                        if (isNaN(minutesVal)) minutesVal = 0;
                    }
                    
                    let freqVal = '';
                    if (freqIdx !== -1 && row[freqIdx] !== undefined && row[freqIdx] !== null && row[freqIdx] !== '') {
                        freqVal = parseFloat(row[freqIdx]);
                        if (isNaN(freqVal)) freqVal = '';
                    }
                    
                    let targetArea = teamName || (state.teams.length > 0 ? state.teams[0] : 'Governança');
                    if (currentUser.perfil === 'OPERADOR' && currentUser.assignedTeam) {
                        targetArea = currentUser.assignedTeam;
                    }
                    
                    if (targetArea && !newTeams.has(targetArea)) {
                        newTeams.add(targetArea);
                    }

                    // Parse multi-responsibles
                    const respsList = splitResponsibles(respRaw);
                    respsList.forEach(rName => {
                        if (rName) {
                            newRespsMap.set(rName, targetArea);
                        }
                    });
                    
                    importedProcesses.push({
                        id: 'proc-' + Date.now() + '-' + Math.floor(Math.random() * 1000) + '-' + importCount,
                        name: activityName,
                        area: targetArea,
                        responsavel: respsList.join(', '),
                        responsaveis: respsList,
                        produto: productName,
                        volume: volumeVal,
                        minutos: minutesVal,
                        qtdExecucao: freqVal,
                        backlogVolume: '',
                        allocatedResource: '',
                        reviewStatus: 'Manter'
                    });
                    importCount++;
                }
            });
            
            if (importedProcesses.length > 0) {
                state.teams = [...newTeams];
                const existingResps = state.responsaveis || [];
                const allRespNames = new Set([
                    ...existingResps.map(r => (typeof r === 'object' ? r.name : r)).filter(Boolean),
                    ...newRespsMap.keys()
                ]);

                state.responsaveis = [...allRespNames].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })).map(name => {
                    const existing = existingResps.find(r => (typeof r === 'object' ? r.name : r) === name);
                    const assignedArea = newRespsMap.get(name) || (existing && typeof existing === 'object' ? existing.area : '');
                    
                    if (existing && typeof existing === 'object') {
                        if (newRespsMap.has(name)) {
                            existing.area = newRespsMap.get(name);
                        }
                        if (existing.email === undefined) {
                            existing.email = '';
                        }
                        return existing;
                    }
                    return { name, email: '', area: assignedArea, horasDia: null, absenteismo: null, diasUteis: null };
                });
                
                // Always append imported processes (Strictly non-destructive import)
                state.processes = [...state.processes, ...importedProcesses];
                
                saveState();
                renderResponsavelFilterOptions();
                renderAreaFilterOptions();
                
                renderCadastrosView();
                renderTable();
                renderBalancingTable();
                renderReviewTable();
                
                alert(`Sucesso! ${importCount} novas atividades foram adicionadas.`);
            } else {
                alert("Nenhuma atividade encontrada na planilha. Verifique se as colunas estão no formato correto.");
            }
        } catch (err) {
            console.error(err);
            alert("Erro ao ler o arquivo Excel. Certifique-se de que é um arquivo .xlsx, .xls ou .csv válido.");
        }
    };
    reader.readAsArrayBuffer(file);
}

// ----------------------------------------------------
// HISTORY TRACKING & CHART SYSTEM
// ----------------------------------------------------

function formatMonth(monthStr) {
    if (!monthStr) return '';
    const [year, month] = monthStr.split('-');
    const monthsShort = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const idx = parseInt(month, 10) - 1;
    return `${monthsShort[idx]}/${year}`;
}

function initHistoryView() {
    const monthInput = document.getElementById('history-month-input');
    if (monthInput && !monthInput.value) {
        // Default to current month (YYYY-MM)
        monthInput.value = new Date().toISOString().slice(0, 7);
    }
    
    renderSnapshotsList();
    populateHistoryItemOptions();
    renderHistoryChart();
}

function saveHistorySnapshot() {
    if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR necessário.'); return; }
    const monthInput = document.getElementById('history-month-input');
    if (!monthInput || !monthInput.value) {
        alert("Selecione um mês válido.");
        return;
    }
    
    const selectedMonth = monthInput.value; // YYYY-MM
    
    // Check if current processes are empty
    if (state.processes.length === 0) {
        alert("Não há atividades cadastradas no Dashboard para salvar.");
        return;
    }
    
    const existingIndex = state.history.findIndex(h => h.month === selectedMonth);
    if (existingIndex !== -1) {
        if (!confirm(`Já existe um registro de volume para ${formatMonth(selectedMonth)}. Deseja sobrescrevê-lo com os dados atuais do Dashboard?`)) {
            return;
        }
    }
    
    const snapshotData = state.processes.map(p => ({
        name: p.name,
        area: p.area,
        responsavel: p.responsavel || 'Sem Responsável',
        volume: p.volume !== null && p.volume !== '' ? parseFloat(p.volume) : 0
    }));
    
    const snapshot = {
        month: selectedMonth,
        data: snapshotData
    };
    
    if (existingIndex !== -1) {
        state.history[existingIndex] = snapshot;
    } else {
        state.history.push(snapshot);
    }
    
    // Keep chronologically sorted
    state.history.sort((a, b) => a.month.localeCompare(b.month));
    saveState();
    
    renderSnapshotsList();
    populateHistoryItemOptions();
    renderHistoryChart();
    
    alert(`Registro de demanda para ${formatMonth(selectedMonth)} foi salvo com sucesso!`);
}

function renderSnapshotsList() {
    const container = document.getElementById('history-snapshots-list');
    if (!container) return;
    
    if (!state.history || state.history.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: var(--text-muted); padding: 2rem;">
                <i class="fa-solid fa-folder-open" style="font-size: 2rem; margin-bottom: 0.5rem; display: block; opacity: 0.5;"></i>
                Nenhum registro mensal salvo.
            </div>
        `;
        return;
    }
    
    let html = '<div style="display: flex; flex-direction: column; gap: 0.75rem;">';
    state.history.forEach(h => {
        const totalVolume = h.data.reduce((sum, d) => sum + d.volume, 0);
        html += `
            <div class="glass-panel" style="display: flex; justify-content: space-between; align-items: center; padding: 0.75rem 1rem; border-radius: 8px; border: 1px solid rgba(255,255,255,0.05); background: rgba(255,255,255,0.01);">
                <div>
                    <h4 style="margin: 0; font-size: 0.95rem; font-weight: 600; color: var(--text-primary);">${formatMonth(h.month)}</h4>
                    <span style="font-size: 0.8rem; color: var(--text-secondary);">${h.data.length} atividades • Vol: ${totalVolume.toFixed(0)}</span>
                </div>
                <button class="btn-row-action btn-delete-snapshot" data-permissao="ADMIN" data-month="${h.month}" title="Excluir Registro" style="color: var(--color-danger); background: transparent; border: none; cursor: pointer; font-size: 0.9rem; padding: 0.2rem;">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `;
    });
    html += '</div>';
    container.innerHTML = html;
    
    // Add delete listeners
    container.querySelectorAll('.btn-delete-snapshot').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Perfil ADMIN necessário.'); return; }
            const btnEl = e.currentTarget;
            const month = btnEl.dataset.month;
            if (confirm(`Tem certeza que deseja excluir o registro de ${formatMonth(month)}?`)) {
                state.history = state.history.filter(h => h.month !== month);
                saveState();
                initHistoryView();
            }
        });
    });
}

function populateHistoryItemOptions() {
    const type = document.getElementById('filter-history-type').value;
    const itemsSet = new Set();
    
    // Collect from history data
    if (state.history) {
        state.history.forEach(h => {
            h.data.forEach(d => {
                if (type === 'atividade') itemsSet.add(d.name);
                else if (type === 'area') itemsSet.add(d.area);
                else if (type === 'responsavel') itemsSet.add(d.responsavel);
            });
        });
    }
    
    // Collect from current processes as fallback/addition
    state.processes.forEach(p => {
        if (type === 'atividade') itemsSet.add(p.name);
        else if (type === 'area') itemsSet.add(p.area);
        else if (type === 'responsavel') itemsSet.add(p.responsavel || 'Sem Responsável');
    });
    
    const items = [...itemsSet].sort();
    const selectItem = document.getElementById('filter-history-item');
    if (!selectItem) return;
    
    if (items.length === 0) {
        selectItem.innerHTML = '<option value="">Nenhum item disponível</option>';
        return;
    }
    
    const currentVal = selectItem.value;
    selectItem.innerHTML = items.map(item => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('');
    
    if (items.includes(currentVal)) {
        selectItem.value = currentVal;
    }
}

function renderHistoryChart() {
    const chartCanvas = document.getElementById('chart-history');
    if (!chartCanvas) return;
    
    const type = document.getElementById('filter-history-type').value;
    const selectedItem = document.getElementById('filter-history-item').value;
    
    // Destroy previous instance
    if (window.historyChartInstance) {
        window.historyChartInstance.destroy();
    }
    
    if (!state.history || state.history.length === 0 || !selectedItem) {
        // Draw empty chart state if no data
        const ctx = chartCanvas.getContext('2d');
        ctx.clearRect(0, 0, chartCanvas.width, chartCanvas.height);
        return;
    }
    
    const labels = state.history.map(h => formatMonth(h.month));
    const dataValues = state.history.map(h => {
        // Aggregate volume for the selected item in this month's data
        let sum = 0;
        h.data.forEach(d => {
            if (type === 'atividade' && d.name === selectedItem) {
                sum += d.volume;
            } else if (type === 'area' && d.area === selectedItem) {
                sum += d.volume;
            } else if (type === 'responsavel' && d.responsavel === selectedItem) {
                sum += d.volume;
            }
        });
        return sum;
    });
    
    const isDark = document.body.classList.contains('dark-theme');
    const style = getComputedStyle(document.body);
    const textColor = style.getPropertyValue('--text-secondary').trim();
    const gridColor = style.getPropertyValue('--border-color').trim();
    const primaryColor = style.getPropertyValue('--color-primary').trim();
    
    const ctx = chartCanvas.getContext('2d');
    
    // Create gradient fill under line
    const gradient = ctx.createLinearGradient(0, 0, 0, 300);
    gradient.addColorStop(0, 'rgba(235, 92, 39, 0.35)');
    gradient.addColorStop(1, 'rgba(235, 92, 39, 0.0)');
    
    window.historyChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: `Volume (${selectedItem})`,
                data: dataValues,
                borderColor: primaryColor,
                backgroundColor: gradient,
                borderWidth: 3,
                fill: true,
                tension: 0.3,
                pointBackgroundColor: primaryColor,
                pointBorderColor: '#fff',
                pointHoverRadius: 7,
                pointHoverBackgroundColor: primaryColor,
                pointHoverBorderColor: '#fff',
                pointRadius: 4,
                pointHitRadius: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: isDark ? '#1e1b18' : '#fff',
                    titleColor: isDark ? '#fff' : '#1e1b18',
                    bodyColor: isDark ? '#fff' : '#1e1b18',
                    borderColor: primaryColor,
                    borderWidth: 1,
                    cornerRadius: 8,
                    padding: 10,
                    displayColors: false
                }
            },
            scales: {
                x: {
                    grid: { color: gridColor, drawBorder: false },
                    ticks: { color: textColor, font: { family: 'inherit', size: 11 } }
                },
                y: {
                    grid: { color: gridColor, drawBorder: false },
                    ticks: { color: textColor, font: { family: 'inherit', size: 11 } },
                    beginAtZero: true
                }
            }
        }
    });
}

// ----------------------------------------------------
// CADASTROS VIEW SYSTEM
// ----------------------------------------------------

// State tracking for accordion expansion in Cadastros view
const expandedCadastrosTableTeams = {};

function toggleCadastrosTeam(team, rowClass, headerElement) {
    const headerTr = headerElement ? headerElement.closest('tr') : document.querySelector(`.cadastros-team-header-row[data-team="${team}"]`);
    if (!headerTr) return;
    
    const icon = headerTr.querySelector('i');
    const isCurrentlyOpen = icon ? icon.classList.contains('fa-chevron-down') : true;
    const newOpen = !isCurrentlyOpen;
    
    expandedCadastrosTableTeams[team] = newOpen;
    
    if (icon) {
        icon.className = newOpen ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right';
        icon.style.width = '20px';
        icon.style.color = 'var(--text-primary)';
    }
    
    const rows = document.querySelectorAll('.' + rowClass);
    rows.forEach(r => {
        r.style.display = newOpen ? 'table-row' : 'none';
    });
}

function toggleAllCadastrosTeams() {
    const headers = document.querySelectorAll('.cadastros-team-header-row');
    if (headers.length === 0) return;
    
    const anyOpen = Array.from(headers).some(h => {
        const icon = h.querySelector('i');
        return icon && icon.classList.contains('fa-chevron-down');
    });
    
    const targetState = !anyOpen;
    
    headers.forEach(h => {
        const team = h.getAttribute('data-team');
        const rowClass = h.getAttribute('data-row-class');
        if (team) expandedCadastrosTableTeams[team] = targetState;
        
        const icon = h.querySelector('i');
        if (icon) {
            icon.className = targetState ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right';
            icon.style.width = '20px';
            icon.style.color = 'var(--text-primary)';
        }
        
        if (rowClass) {
            document.querySelectorAll('.' + rowClass).forEach(r => {
                r.style.display = targetState ? 'table-row' : 'none';
            });
        }
    });
    
    const btnToggleAll = document.getElementById('btn-cadastros-toggle-all');
    if (btnToggleAll) {
        btnToggleAll.innerHTML = targetState
            ? '<i class="fa-solid fa-chevron-up"></i> Recolher Todas'
            : '<i class="fa-solid fa-chevron-down"></i> Expandir Todas';
    }
}

function renderCadastrosView() {
    const teamsList = document.getElementById('cadastros-teams-list');
    const responsiblesList = document.getElementById('cadastros-responsibles-list');
    const tableBody = document.getElementById('cadastros-table-body');
    const activityCountBadge = document.getElementById('cadastros-activity-count');
    
    if (!teamsList || !responsiblesList || !tableBody || !activityCountBadge) return;
    
    // Clear new responsible inputs and set readOnly to prevent browser autofill
    const inputNewResp = document.getElementById('input-new-responsible');
    if (inputNewResp) {
        if (!inputNewResp._hasUserTyping) {
            inputNewResp.value = '';
        }
        inputNewResp.readOnly = true;
        inputNewResp.onfocus = function() { this.readOnly = false; };
        if (!inputNewResp._boundTypingTracker) {
            inputNewResp._boundTypingTracker = true;
            inputNewResp.addEventListener('input', () => {
                inputNewResp._hasUserTyping = inputNewResp.value.trim().length > 0;
            });
        }
    }
    const inputNewRespEmail = document.getElementById('input-new-responsible-email');
    if (inputNewRespEmail) {
        if (!inputNewRespEmail._hasUserTyping) {
            inputNewRespEmail.value = '';
        }
        inputNewRespEmail.readOnly = true;
        inputNewRespEmail.onfocus = function() { this.readOnly = false; };
        if (!inputNewRespEmail._boundTypingTracker) {
            inputNewRespEmail._boundTypingTracker = true;
            inputNewRespEmail.addEventListener('input', () => {
                inputNewRespEmail._hasUserTyping = inputNewRespEmail.value.trim().length > 0;
            });
        }
    }

    // Populate new responsible team select options
    const newRespTeamSelect = document.getElementById('select-new-responsible-team');
    if (newRespTeamSelect) {
        if (currentUser.perfil === 'OPERADOR' && currentUser.assignedTeam) {
            newRespTeamSelect.innerHTML = `<option value="${escapeHtml(currentUser.assignedTeam)}">${escapeHtml(currentUser.assignedTeam)}</option>`;
        } else {
            const teamOptions = (state.teams || []).map(team => `
                <option value="${escapeHtml(team)}">${escapeHtml(team)}</option>
            `).join('');
            newRespTeamSelect.innerHTML = `<option value="" disabled selected>${t('opt_select_team', 'Selecione a equipe')}</option>` + teamOptions;
        }
    }

    // 1. Render Teams List
    if (!state.teams || state.teams.length === 0) {
        if(teamsList) teamsList.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem; padding: 0.5rem;">${t('empty_no_teams', 'Nenhuma equipe cadastrada.')}</div>`;
    } else {
        if(teamsList) {
            teamsList.innerHTML = state.teams.map(team => {
                const hierarchy = (state.teamHierarchy && state.teamHierarchy[team]) || {};
                const coordName = hierarchy.coordenador ? hierarchy.coordenador : '';
                const coordEmail = hierarchy.coordenadorEmail ? hierarchy.coordenadorEmail : '';
                const coordHtml = coordName 
                    ? `<div style="font-size: 0.73rem; color: var(--text-muted); margin-top: 0.15rem; display: flex; align-items: center; gap: 0.25rem;"><i class="fa-solid fa-user-tie" style="font-size: 0.65rem; color: var(--color-primary);"></i> ${t('lbl_coord', 'Coord:')} ${escapeHtml(coordName)}${coordEmail ? ` <span style="opacity: 0.75; font-size: 0.68rem;">(${escapeHtml(coordEmail)})</span>` : ''}</div>`
                    : `<div style="font-size: 0.73rem; color: var(--text-muted); margin-top: 0.15rem; opacity: 0.6;">${t('lbl_no_coord', 'Sem Coordenador')}</div>`;

                return `
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 0.45rem 0.65rem; border-radius: 6px; border: 1px solid rgba(255,255,255,0.03); background: rgba(255,255,255,0.01);">
                        <div style="display: flex; flex-direction: column;">
                            <span style="font-size: 0.85rem; font-weight: 500; color: var(--text-primary);">${escapeHtml(team)}</span>
                            ${coordHtml}
                        </div>
                        <div style="display: flex; gap: 0.35rem; align-items: center;">
                            <button class="btn-edit-team-item" data-permissao="ADMIN" data-team="${escapeHtml(team)}" style="background: transparent; border: none; color: var(--text-secondary); cursor: pointer; font-size: 0.8rem; padding: 0.2rem;" title="Editar Equipe">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button class="btn-delete-team-item" data-permissao="ADMIN" data-team="${escapeHtml(team)}" style="background: transparent; border: none; color: var(--color-danger); cursor: pointer; font-size: 0.8rem; padding: 0.2rem;" title="Excluir Equipe">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
            
            teamsList.querySelectorAll('.btn-edit-team-item').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Apenas administradores podem editar equipes.'); return; }
                    const team = btn.getAttribute('data-team');
                    openNewTeamModal(team);
                });
            });

            teamsList.querySelectorAll('.btn-delete-team-item').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (!verificarPermissao('ADMIN')) { alert('Acesso negado: Perfil ADMIN necessário.'); return; }
                    const team = btn.getAttribute('data-team');
                    if (confirm(`${t('confirm_delete_team', 'Deseja realmente excluir a equipe')} "${team}"? ${t('confirm_delete_team_msg', 'Todos os responsáveis e atividades desta equipe ficarão "Sem Equipe".')}`)) {
                        state.teams = state.teams.filter(t => t !== team);
                        state.processes.forEach(p => {
                            if (p.area === team) p.area = '';
                        });
                        if (state.responsaveis) {
                            state.responsaveis.forEach(r => {
                                if (r.area === team) r.area = '';
                            });
                        }
                        if (state.teamHierarchy) {
                            delete state.teamHierarchy[team];
                        }
                        saveState();
                        renderCadastrosView();
                        renderAreaFilterOptions();
                        renderTable();
                        renderBalancingTable();
                        renderReviewTable();
                    }
                });
            });
        }
    }

    // Helper to toggle accordion
    const toggleAccordion = (headerDiv, contentDiv) => {
        const isHidden = contentDiv.style.display === 'none';
        contentDiv.style.display = isHidden ? 'flex' : 'none';
        const icon = headerDiv.querySelector('i');
        if(icon) {
            icon.className = isHidden ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right';
        }
        // Limpar qualquer autofill não digitado pelo usuário
        const emailInput = document.getElementById('input-new-responsible-email');
        if (emailInput && !emailInput._hasUserTyping) {
            emailInput.value = '';
        }
        const respInput = document.getElementById('input-new-responsible');
        if (respInput && !respInput._hasUserTyping) {
            respInput.value = '';
        }
    };

    // 2. Render Responsibles List (Accordion by Team)
    responsiblesList.innerHTML = '';
    
    if (!state.responsaveis || state.responsaveis.length === 0) {
        responsiblesList.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem; padding: 0.5rem;">${t('empty_no_responsaveis', 'Nenhum responsável cadastrado.')}</div>`;
    } else {
        const teamsToRender = [...(state.teams || []), t('lbl_no_team', 'Sem Equipe')];
        
        teamsToRender.forEach(team => {
            const teamResps = (state.responsaveis || []).filter(r => {
                const rArea = typeof r === 'object' ? r.area : '';
                if (team === t('lbl_no_team', 'Sem Equipe')) {
                    return !rArea || !state.teams.includes(rArea);
                }
                return rArea === team;
            });
            
            if (teamResps.length === 0) return;
            
            const header = document.createElement('div');
            header.style.cssText = 'display: flex; align-items: center; gap: 0.5rem; cursor: pointer; padding: 0.5rem; background: rgba(255,255,255,0.05); border-radius: 4px; font-weight: 500; font-size: 0.85rem; user-select: none; border: 1px solid rgba(255,255,255,0.02); margin-top: 0.5rem;';
            header.innerHTML = `<i class="fa-solid fa-chevron-right" style="width: 15px; text-align: center;"></i> ${escapeHtml(team)} <span style="background: rgba(255,255,255,0.1); padding: 0.1rem 0.4rem; border-radius: 10px; font-size: 0.7rem; margin-left: auto;">${teamResps.length}</span>`;
            
            const contentContainer = document.createElement('div');
            contentContainer.style.cssText = 'display: none; flex-direction: column; gap: 0.5rem; padding-left: 0.5rem; margin-top: 0.5rem; margin-bottom: 0.5rem;';
            
            header.addEventListener('click', () => toggleAccordion(header, contentContainer));
            
            teamResps.forEach(resp => {
                const container = document.createElement('div');
                container.className = 'resp-item-container';
                container.style.cssText = 'display: flex; flex-direction: column; gap: 0.5rem; padding: 0.5rem 0.6rem; border-radius: 6px; border: 1px solid rgba(255,255,255,0.03); background: rgba(255,255,255,0.01);';
                
                const headerRow = document.createElement('div');
                headerRow.style.cssText = 'display: flex; justify-content: space-between; align-items: center;';
                
                const nameSpan = document.createElement('span');
                nameSpan.style.cssText = 'font-size: 0.85rem; font-weight: 500; color: var(--text-primary);';
                
                const canEditResp = podeEditarArea(resp.area);
                const hasOverrides = resp.horasDia !== null || resp.absenteismo !== null || resp.diasUteis !== null;
                nameSpan.innerHTML = `
                    <div style="display: flex; flex-direction: column;">
                        <span style="font-weight: 600; color: var(--text-primary);">${escapeHtml(resp.name)}</span>
                        ${resp.email ? `<span style="font-size: 0.72rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.25rem;"><i class="fa-regular fa-envelope" style="font-size: 0.65rem;"></i> ${escapeHtml(resp.email)}</span>` : ''}
                    </div>
                    ${hasOverrides ? `<i class="fa-solid fa-user-gear" style="color: var(--color-primary); font-size: 0.75rem; margin-left: 0.25rem;" title="${t('lbl_custom_params', 'Parâmetros customizados ativos')}"></i>` : ''}
                `;
                
                const btnGroup = document.createElement('div');
                btnGroup.style.cssText = 'display: flex; align-items: center; gap: 0.5rem;';
                
                const btnConfig = document.createElement('button');
                btnConfig.className = 'btn-config-resp-item';
                btnConfig.setAttribute('data-permissao', 'OPERADOR,ADMIN');
                btnConfig.style.cssText = 'background: transparent; border: none; color: var(--color-primary); cursor: pointer; font-size: 0.85rem; padding: 0.2rem; display: flex; align-items: center; justify-content: center;';
                btnConfig.title = t('btn_config_capacity', 'Configurar Parâmetros de Capacidade');
                btnConfig.innerHTML = '<i class="fa-solid fa-cog"></i>';
                if (!canEditResp && currentUser.perfil !== 'ADMIN') {
                    btnConfig.style.display = 'none';
                }
                
                const btnDelete = document.createElement('button');
                btnDelete.className = 'btn-delete-resp-item';
                btnDelete.setAttribute('data-permissao', 'OPERADOR,ADMIN');
                btnDelete.style.cssText = 'background: transparent; border: none; color: var(--color-danger); cursor: pointer; font-size: 0.85rem; padding: 0.2rem; display: flex; align-items: center; justify-content: center;';
                btnDelete.title = t('btn_delete_resp', 'Excluir Responsável');
                btnDelete.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
                if (!canEditResp && currentUser.perfil !== 'ADMIN') {
                    btnDelete.style.display = 'none';
                }
                
                btnGroup.appendChild(btnConfig);
                btnGroup.appendChild(btnDelete);
                headerRow.appendChild(nameSpan);
                headerRow.appendChild(btnGroup);
                container.appendChild(headerRow);
                
                btnConfig.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openCapacityModal(resp.name);
                });
                
                btnDelete.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (!verificarPermissao('OPERADOR')) { showToast('Acesso negado: Perfil OPERADOR ou ADMIN necessário.', 'error'); return; }
                    if (!podeEditarArea(resp.area)) { alert(`${t('msg_access_denied_team', 'Acesso negado: Você só pode excluir responsáveis da sua própria equipe')} (${currentUser.assignedTeam}).`); return; }
                    if (confirm(`${t('confirm_delete_resp', 'Tem certeza que deseja excluir o responsável')} "${resp.name}"? ${t('confirm_delete_resp_msg', 'Todas as atividades sob sua responsabilidade ficarão sem responsável.')}`)) {
                        state.responsaveis = state.responsaveis.filter(r => (typeof r === 'object' ? r.name : r) !== resp.name);
                        state.processes.forEach(p => {
                            if (p.responsavel === resp.name) p.responsavel = '';
                        });
                        saveState();
                        renderCadastrosView();
                        renderResponsavelFilterOptions();
                        renderTable();
                        renderBalancingTable();
                        renderReviewTable();
                    }
                });
                
                contentContainer.appendChild(container);
            });
            
            responsiblesList.appendChild(header);
            responsiblesList.appendChild(contentContainer);
        });
    }

    // ----------------------------------------------------
    // POPULAR E SINCRONIZAR BARRA DE FILTROS DE CADASTROS
    // ----------------------------------------------------
    const filterSearchEl = document.getElementById('cadastros-filter-search');
    const filterAreaEl = document.getElementById('cadastros-filter-area');
    const filterRespEl = document.getElementById('cadastros-filter-resp');
    const filterProductEl = document.getElementById('cadastros-filter-product');
    const filterRpaEl = document.getElementById('cadastros-filter-rpa');
    const btnClearFilters = document.getElementById('btn-cadastros-clear-filters');

    // Prevenir auto-preenchimento indevido do navegador nos campos de busca e produto
    if (filterProductEl) {
        if (!filterProductEl._hasUserTyping) {
            filterProductEl.value = '';
        }
        filterProductEl.readOnly = true;
        filterProductEl.onfocus = function() { this.readOnly = false; };
        if (!filterProductEl._boundTypingTracker) {
            filterProductEl._boundTypingTracker = true;
            filterProductEl.addEventListener('input', () => {
                filterProductEl._hasUserTyping = filterProductEl.value.trim().length > 0;
                renderCadastrosTable();
            });
        }
    }

    if (filterSearchEl) {
        if (!filterSearchEl._hasUserTyping) {
            filterSearchEl.value = '';
        }
        filterSearchEl.readOnly = true;
        filterSearchEl.onfocus = function() { this.readOnly = false; };
        if (!filterSearchEl._boundTypingTracker) {
            filterSearchEl._boundTypingTracker = true;
            filterSearchEl.addEventListener('input', () => {
                filterSearchEl._hasUserTyping = filterSearchEl.value.trim().length > 0;
                renderCadastrosTable();
            });
        }
    }

    if (filterAreaEl) {
        const curArea = filterAreaEl.value;
        const areaOptions = [`<option value="">${t('opt_all_areas', 'Todas as Áreas')}</option>`]
            .concat((state.teams || []).map(t => `<option value="${escapeHtml(t)}" ${t === curArea ? 'selected' : ''}>${escapeHtml(t)}</option>`))
            .concat([`<option value="Outros / Sem Equipe" ${curArea === 'Outros / Sem Equipe' ? 'selected' : ''}>${t('lbl_other_no_team', 'Outros / Sem Equipe')}</option>`]);
        filterAreaEl.innerHTML = areaOptions.join('');
    }

    if (filterRespEl) {
        const curResp = filterRespEl.value;
        const allResps = (state.responsaveis || []).map(r => typeof r === 'object' ? r.name : r).filter(Boolean);
        const uniqueResps = [...new Set(allResps)].sort();
        const respOptions = [`<option value="">${t('opt_all_resps', 'Todos os Responsáveis')}</option>`]
            .concat(uniqueResps.map(r => `<option value="${escapeHtml(r)}" ${r === curResp ? 'selected' : ''}>${escapeHtml(r)}</option>`))
            .concat([`<option value="__SEM_RESP__" ${curResp === '__SEM_RESP__' ? 'selected' : ''}>${t('lbl_no_resp', 'Sem Responsável')}</option>`]);
        filterRespEl.innerHTML = respOptions.join('');
    }

    // Attach real-time filter listeners once
    if (filterAreaEl && !filterAreaEl._boundFilter) {
        filterAreaEl._boundFilter = true;
        filterAreaEl.addEventListener('change', () => renderCadastrosTable());
    }
    if (filterRespEl && !filterRespEl._boundFilter) {
        filterRespEl._boundFilter = true;
        filterRespEl.addEventListener('change', () => renderCadastrosTable());
    }
    if (filterRpaEl && !filterRpaEl._boundFilter) {
        filterRpaEl._boundFilter = true;
        filterRpaEl.addEventListener('change', () => renderCadastrosTable());
    }
    if (btnClearFilters && !btnClearFilters._boundFilter) {
        btnClearFilters._boundFilter = true;
        btnClearFilters.addEventListener('click', () => {
            if (filterSearchEl) {
                filterSearchEl._hasUserTyping = false;
                filterSearchEl.value = '';
            }
            if (filterAreaEl) filterAreaEl.value = '';
            if (filterRespEl) filterRespEl.value = '';
            if (filterProductEl) {
                filterProductEl._hasUserTyping = false;
                filterProductEl.value = '';
            }
            if (filterRpaEl) filterRpaEl.value = '';
            renderCadastrosTable();
        });
    }

    function renderCadastrosTable() {
        const searchVal = filterSearchEl ? filterSearchEl.value.trim().toLowerCase() : '';
        const areaVal = filterAreaEl ? filterAreaEl.value : '';
        const respVal = filterRespEl ? filterRespEl.value : '';
        const productVal = filterProductEl ? filterProductEl.value.trim().toLowerCase() : '';
        const rpaVal = filterRpaEl ? filterRpaEl.value : '';
        const isAnyFilterActive = !!(searchVal || areaVal || respVal || productVal || rpaVal);

        const filteredProcesses = state.processes.filter(proc => {
            // 1. Demanda / Atividade
            if (searchVal && !(proc.name || '').toLowerCase().includes(searchVal)) return false;

            // 2. Área / Equipe
            if (areaVal) {
                if (areaVal === 'Outros / Sem Equipe' || areaVal === t('lbl_other_no_team', 'Outros / Sem Equipe')) {
                    if (proc.area && state.teams.includes(proc.area)) return false;
                } else if (proc.area !== areaVal) {
                    return false;
                }
            }

            // 3. Responsável
            if (respVal) {
                const resps = getProcessResponsaveis(proc);
                if (respVal === '__SEM_RESP__') {
                    if (resps.length > 0) return false;
                } else {
                    if (!resps.includes(respVal)) return false;
                }
            }

            // 4. Produto
            if (productVal) {
                const prod = (proc.produto || '').toLowerCase();
                if (!prod.includes(productVal)) return false;
            }

            // 5. RPA
            if (rpaVal === 'sim') {
                if (!isRpaActivity(proc)) return false;
            } else if (rpaVal === 'nao') {
                if (isRpaActivity(proc)) return false;
            }

            return true;
        });

        const isHsp = currentCountry === 'HISPANA';
        const totalCols = (currentUser.perfil === 'ADMIN' ? 7 : (currentUser.perfil === 'OPERADOR' ? 6 : 5)) - (isHsp ? 1 : 0);

        // Render Activities Table (Accordion by Team)
        tableBody.innerHTML = '';
        activityCountBadge.textContent = isAnyFilterActive
            ? `${filteredProcesses.length} / ${state.processes.length}`
            : `${state.processes.length}`;
        
        if (filteredProcesses.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="${totalCols}" style="text-align: center; color: var(--text-muted); padding: 2.5rem 1rem;">
                        <div style="font-size: 1.1rem; margin-bottom: 0.4rem; color: var(--text-secondary);"><i class="fa-solid fa-filter-circle-xmark"></i> ${t('empty_no_activities_found', 'Nenhuma atividade encontrada')}</div>
                        <span style="font-size: 0.85rem; opacity: 0.7;">${t('empty_adjust_filters', 'Tente ajustar ou limpar os filtros aplicados acima.')}</span>
                    </td>
                </tr>
            `;
            const btnBulkDelete = document.getElementById('btn-cadastros-delete-selected');
            if (btnBulkDelete) btnBulkDelete.style.display = 'none';
            const selectAllCb = document.getElementById('cadastros-select-all');
            if (selectAllCb) selectAllCb.checked = false;
            return;
        }
        
        const activityTeamsToRender = [...(state.teams || []), t('lbl_other_no_team', 'Outros / Sem Equipe')];
        
        activityTeamsToRender.forEach((team, teamIndex) => {
            let teamProcs = [];
            if (team === t('lbl_other_no_team', 'Outros / Sem Equipe')) {
                teamProcs = filteredProcesses.filter(p => !p.area || !state.teams.includes(p.area));
            } else {
                teamProcs = filteredProcesses.filter(p => p.area === team);
            }
            
            if (teamProcs.length === 0) return;
            
            // Ordenação Alfabética A-Z das Atividades da Equipe
            teamProcs.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));
            
            const rowClass = 'team-activity-row-' + teamIndex;
            // Se houver filtros ativos, expande automaticamente se ainda não definido
            const isExpanded = (expandedCadastrosTableTeams[team] !== undefined)
                ? expandedCadastrosTableTeams[team]
                : true;
            
            // Header Row
            const headerTr = document.createElement('tr');
            headerTr.className = 'cadastros-team-header-row';
            headerTr.setAttribute('data-team', team);
            headerTr.setAttribute('data-row-class', rowClass);
            headerTr.style.cssText = 'background: rgba(255,255,255,0.03); cursor: pointer; user-select: none; transition: background 0.15s;';
            headerTr.onmouseover = () => { headerTr.style.background = 'rgba(255,255,255,0.06)'; };
            headerTr.onmouseout = () => { headerTr.style.background = 'rgba(255,255,255,0.03)'; };
            headerTr.innerHTML = `
                <td colspan="${totalCols}" style="padding: 0.8rem; font-weight: 600; color: var(--text-primary); border-top: 1px solid rgba(255,255,255,0.05); border-bottom: 1px solid rgba(255,255,255,0.05); cursor: pointer;">
                    <i class="${isExpanded ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right'}" style="width: 20px; color: var(--text-primary); margin-right: 0.25rem;"></i> ${escapeHtml(team)} <span style="background: rgba(255,255,255,0.1); color: var(--text-secondary); padding: 0.1rem 0.5rem; border-radius: 10px; font-size: 0.75rem; margin-left: 0.5rem;">${teamProcs.length} ${t('lbl_activities_count', 'atividades')}</span>
                </td>
            `;
            headerTr.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleCadastrosTeam(team, rowClass, headerTr);
            });
            tableBody.appendChild(headerTr);
            
            // Activity Rows
            teamProcs.forEach(proc => {
                const tr = document.createElement('tr');
                tr.className = rowClass;
                tr.style.display = isExpanded ? 'table-row' : 'none';
                tr.dataset.id = proc.id;
                tr.dataset.area = proc.area || '';
                
                const canEditThisArea = podeEditarArea(proc.area);
                const isConsulta = currentUser.perfil === 'CONSULTA';
                const isRowDisabled = isConsulta || !canEditThisArea;
                
                const teamOptions = `<option value="">-- ${t('lbl_no_team', 'Sem Equipe')} --</option>` +
                    state.teams.map(t => `
                        <option value="${escapeHtml(t)}" ${proc.area === t ? 'selected' : ''}>${escapeHtml(t)}</option>
                    `).join('');
                    
                const currentResps = getProcessResponsaveis(proc);
                const teamResps = (state.responsaveis || []).filter(resp => {
                    const rName = typeof resp === 'object' ? resp.name : resp;
                    const rArea = typeof resp === 'object' ? resp.area : '';
                    return !proc.area || !rArea || rArea === proc.area || currentResps.includes(rName);
                });
                const respsToDisplay = teamResps.length > 0 ? teamResps : (state.responsaveis || []);
                
                const assignedBadgesHtml = currentResps.map(rName => `
                    <span class="badge-resp-tag" style="font-size: 0.78rem; padding: 0.15rem 0.45rem; border-radius: 12px; background: rgba(99, 102, 241, 0.12); color: #818cf8; border: 1px solid rgba(99, 102, 241, 0.25); display: inline-flex; align-items: center; gap: 0.3rem;">
                        ${escapeHtml(rName)}
                        ${!isRowDisabled ? `<i class="fa-solid fa-xmark remove-resp-btn" data-resp="${escapeHtml(rName)}" style="cursor: pointer; opacity: 0.7; font-size: 0.7rem;" title="Remover ${escapeHtml(rName)}"></i>` : ''}
                    </span>
                `).join('');

                const unassignedResps = respsToDisplay.filter(resp => {
                    const rName = typeof resp === 'object' ? resp.name : resp;
                    return !currentResps.includes(rName);
                });

                const unassignedOptionsHtml = `<option value="">${t('btn_add_resp_option', '+ Responsável')}</option>` +
                    unassignedResps.map(resp => {
                        const rName = typeof resp === 'object' ? resp.name : resp;
                        return `<option value="${escapeHtml(rName)}">${escapeHtml(rName)}</option>`;
                    }).join('');
                    
                const isRpa = isRpaActivity(proc);
                
                tr.innerHTML = `
                    <td class="col-select-admin" style="text-align: center; ${currentUser.perfil === 'ADMIN' ? '' : 'display: none;'}">
                        <input type="checkbox" class="cadastros-row-checkbox" data-id="${proc.id}" ${isRowDisabled ? 'disabled style="opacity: 0.3; pointer-events: none;"' : ''}>
                    </td>
                    <td>
                        <input type="text" class="input-activity-name-cell" value="${escapeHtml(proc.name)}" ${isRowDisabled ? 'readonly style="width: 100%; border: none; background: transparent; color: var(--text-primary); outline: none; padding: 0.3rem 0.5rem; border-radius: 4px; opacity: 0.7; pointer-events: none;"' : 'style="width: 100%; border: none; background: transparent; color: var(--text-primary); outline: none; padding: 0.3rem 0.5rem; border-radius: 4px;"'}>
                    </td>
                    <td>
                        <select class="select-activity-team-cell" ${isRowDisabled ? 'disabled style="width: 100%; border: none; background: transparent; color: var(--text-primary); outline: none; padding: 0.3rem 0.5rem; border-radius: 4px; opacity: 0.7; pointer-events: none;"' : 'style="width: 100%; border: none; background: transparent; color: var(--text-primary); outline: none; padding: 0.3rem 0.5rem; border-radius: 4px; cursor: pointer;"'}>
                            ${teamOptions}
                        </select>
                    </td>
                    <td>
                        <div class="cadastros-resp-container" style="display: flex; flex-wrap: wrap; gap: 0.3rem; align-items: center; padding: 0.2rem 0;">
                            ${assignedBadgesHtml}
                            <select class="select-activity-add-resp" ${isRowDisabled ? 'disabled style="display: none;"' : 'style="border: 1px dashed var(--border-color); background: rgba(255,255,255,0.03); color: var(--text-secondary); outline: none; padding: 0.2rem 0.4rem; border-radius: 4px; font-size: 0.78rem; cursor: pointer;"'}>
                                ${unassignedOptionsHtml}
                            </select>
                        </div>
                    </td>
                    <td>
                        <input type="text" class="input-activity-product-cell" value="${escapeHtml(proc.produto || '')}" placeholder="${t('placeholder_product_opt', 'Produto (Opcional)')}" ${isRowDisabled ? 'readonly style="width: 100%; border: none; background: transparent; color: var(--text-primary); outline: none; padding: 0.3rem 0.5rem; border-radius: 4px; opacity: 0.7; pointer-events: none;"' : 'style="width: 100%; border: none; background: transparent; color: var(--text-primary); outline: none; padding: 0.3rem 0.5rem; border-radius: 4px;"'}>
                    </td>
                    <td class="col-rpa-cell" style="text-align: center; ${isHsp ? 'display: none;' : ''}">
                        <label style="display: inline-flex; align-items: center; gap: 0.35rem; cursor: ${isRowDisabled ? 'not-allowed' : 'pointer'}; font-size: 0.8rem; user-select: none; ${isRowDisabled ? 'pointer-events: none;' : ''}">
                            <input type="checkbox" class="cb-activity-rpa" ${isRpa ? 'checked' : ''} ${isRowDisabled ? 'disabled style="pointer-events: none; opacity: 0.4;"' : ''}>
                            <span class="label-rpa-text" style="${isRpa ? 'color: #a78bfa; font-weight: 600;' : 'color: var(--text-muted);'} ${isRowDisabled ? 'opacity: 0.6;' : ''}">🤖 RPA</span>
                        </label>
                    </td>
                    <td class="col-acao-excluir" style="text-align: center; ${isConsulta ? 'display: none;' : ''}">
                        ${canEditThisArea ? `
                        <button class="btn-row-action btn-delete-activity-cell" style="background: transparent; border: none; color: var(--color-danger); cursor: pointer; font-size: 0.95rem; padding: 0.2rem;" title="Excluir Atividade">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>` : ''}
                    </td>
                `;
                
                const rowCheckbox = tr.querySelector('.cadastros-row-checkbox');
                if (rowCheckbox && !isRowDisabled) {
                    rowCheckbox.addEventListener('change', () => {
                        if (!verificarPermissao('ADMIN')) return;
                        updateBulkDeleteState();
                    });
                }
                
                const rpaCheckbox = tr.querySelector('.cb-activity-rpa');
                if (rpaCheckbox && !isRowDisabled) {
                    rpaCheckbox.addEventListener('change', (e) => {
                        if (!verificarPermissao('OPERADOR')) return;
                        if (!podeEditarArea(proc.area)) {
                            showToast('Acesso negado: Você não pode alterar o status RPA de atividades de outra equipe.', 'error');
                            e.target.checked = !e.target.checked;
                            return;
                        }
                        proc.isRpa = e.target.checked;
                        saveState();
                        renderTable();
                        renderBalancingTable();
                        renderReviewTable();
                        renderAutomationsView();
                        
                        const labelText = tr.querySelector('.label-rpa-text');
                        if (labelText) {
                            labelText.style.color = e.target.checked ? '#a78bfa' : 'var(--text-muted)';
                            labelText.style.fontWeight = e.target.checked ? '600' : 'normal';
                        }
                    });
                }
                
                const nameInput = tr.querySelector('.input-activity-name-cell');
                if (nameInput && !isRowDisabled) {
                    nameInput.addEventListener('change', (e) => {
                        if (!verificarPermissao('OPERADOR')) return;
                        if (!podeEditarArea(proc.area)) return;
                        const val = e.target.value.trim();
                        if (val) {
                            proc.name = val;
                            saveState();
                        } else {
                            e.target.value = proc.name;
                        }
                    });
                    nameInput.addEventListener('focus', () => {
                        if (isRowDisabled) return;
                        nameInput.style.background = 'rgba(255, 255, 255, 0.08)';
                        nameInput.style.border = '1px solid var(--border-color)';
                    });
                    nameInput.addEventListener('blur', () => {
                        nameInput.style.background = 'transparent';
                        nameInput.style.border = 'none';
                    });
                }
                
                const teamSelect = tr.querySelector('.select-activity-team-cell');
                if (teamSelect && !isRowDisabled) {
                    teamSelect.addEventListener('change', (e) => {
                        if (!verificarPermissao('OPERADOR')) return;
                        if (!podeEditarArea(proc.area)) return;
                        const newTeam = e.target.value;
                        if (currentUser.perfil === 'OPERADOR' && newTeam !== currentUser.assignedTeam) {
                            showToast(`Acesso negado: Operadores só podem manter atividades na sua própria equipe (${currentUser.assignedTeam}).`, 'error');
                            renderCadastrosView();
                            return;
                        }
                        proc.area = newTeam;
                        setProcessResponsaveis(proc, []);
                        saveState();
                        
                        renderCadastrosView();
                        renderAreaFilterOptions();
                        renderResponsavelFilterOptions();
                        renderTable();
                        renderBalancingTable();
                        renderReviewTable();
                    });
                    teamSelect.addEventListener('focus', () => {
                        if (isRowDisabled) return;
                        teamSelect.style.background = 'rgba(255, 255, 255, 0.08)';
                        teamSelect.style.border = '1px solid var(--border-color)';
                    });
                    teamSelect.addEventListener('blur', () => {
                        teamSelect.style.background = 'transparent';
                        teamSelect.style.border = 'none';
                    });
                }
                
                // Listeners for multi-responsible badges & add dropdown
                if (!isRowDisabled) {
                    tr.querySelectorAll('.remove-resp-btn').forEach(btn => {
                        btn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            if (!verificarPermissao('OPERADOR')) return;
                            if (!podeEditarArea(proc.area)) return;
                            const respToRemove = btn.dataset.resp;
                            const updated = currentResps.filter(r => r !== respToRemove);
                            setProcessResponsaveis(proc, updated);
                            saveState();
                            renderCadastrosView();
                            renderResponsavelFilterOptions();
                            renderTable();
                            renderBalancingTable();
                            renderReviewTable();
                            renderAutomationsView();
                        });
                    });

                    const addRespSelect = tr.querySelector('.select-activity-add-resp');
                    if (addRespSelect) {
                        addRespSelect.addEventListener('change', (e) => {
                            if (!verificarPermissao('OPERADOR')) return;
                            if (!podeEditarArea(proc.area)) return;
                            const newResp = e.target.value;
                            if (!newResp) return;
                            const updated = [...currentResps, newResp];
                            setProcessResponsaveis(proc, updated);
                            if (isRpaResponsavel(newResp)) {
                                proc.isRpa = true;
                            }
                            saveState();
                            renderCadastrosView();
                            renderResponsavelFilterOptions();
                            renderTable();
                            renderBalancingTable();
                            renderReviewTable();
                            renderAutomationsView();
                        });
                    }
                    
                    const productInput = tr.querySelector('.input-activity-product-cell');
                    if (productInput) {
                        productInput.addEventListener('change', (e) => {
                            if (!verificarPermissao('OPERADOR')) return;
                            if (!podeEditarArea(proc.area)) return;
                            proc.produto = e.target.value.trim();
                            saveState();
                        });
                        productInput.addEventListener('focus', () => {
                            if (isRowDisabled) return;
                            productInput.style.background = 'rgba(255, 255, 255, 0.08)';
                            productInput.style.border = '1px solid var(--border-color)';
                        });
                        productInput.addEventListener('blur', () => {
                            productInput.style.background = 'transparent';
                            productInput.style.border = 'none';
                        });
                    }
                }
                
                const deleteBtn = tr.querySelector('.btn-delete-activity-cell');
                if (deleteBtn) {
                    deleteBtn.addEventListener('click', () => {
                        if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR ou ADMIN necessário.'); return; }
                        if (!podeEditarArea(proc.area)) { showToast(`Acesso negado: Você só pode excluir atividades da sua equipe (${currentUser.assignedTeam}).`, 'error'); return; }
                        if (confirm(`Deseja realmente excluir a atividade "${proc.name}"?`)) {
                            state.processes = state.processes.filter(p => p.id !== proc.id);
                            saveState();
                            renderCadastrosView();
                            renderTable();
                            renderBalancingTable();
                            renderReviewTable();
                            renderAutomationsView();
                        }
                    });
                }
                
                tableBody.appendChild(tr);
            });
        });
        
        updateBulkDeleteState();
        aplicarPerfilDeAcesso();
    }

    renderCadastrosTable();
}

function updateBulkDeleteState() {
    const tableBody = document.getElementById('cadastros-table-body');
    if (!tableBody) return;
    
    const checkboxes = tableBody.querySelectorAll('.cadastros-row-checkbox');
    const checked = [...checkboxes].filter(cb => cb.checked);
    const btnDeleteSelected = document.getElementById('btn-cadastros-delete-selected');
    const countSpan = document.getElementById('cadastros-selected-count');
    const selectAllCheckbox = document.getElementById('cadastros-select-all');
    
    if (btnDeleteSelected && countSpan) {
        if (checked.length > 0) {
            btnDeleteSelected.style.display = 'inline-flex';
            countSpan.textContent = checked.length;
        } else {
            btnDeleteSelected.style.display = 'none';
        }
    }
    
    if (selectAllCheckbox) {
        selectAllCheckbox.checked = checkboxes.length > 0 && checked.length === checkboxes.length;
    }
}

// Modal Parameters and overrides helper functions
function setupModalParametersListeners() {
    const modal = document.getElementById('modal-parameters');
    if (!modal) return;
    
    const closeBtn = document.getElementById('btn-close-modal-param');
    const saveBtn = document.getElementById('btn-modal-param-save');
    const clearBtn = document.getElementById('btn-modal-param-clear');
    
    const inputHoras = document.getElementById('modal-input-horas-dia');
    const inputAbs = document.getElementById('modal-input-absenteismo');
    const inputDias = document.getElementById('modal-input-dias-uteis');
    
    const valHoras = document.getElementById('modal-val-horas-dia');
    const valAbs = document.getElementById('modal-val-absenteismo');
    const valDias = document.getElementById('modal-val-dias-uteis');
    
    const calcReal = document.getElementById('modal-calc-real-dia');
    const calcMes = document.getElementById('modal-calc-mes');
    
    function updateModalCalculations() {
        const hDia = parseFloat(inputHoras.value);
        const abs = parseFloat(inputAbs.value) / 100;
        const dUteis = parseInt(inputDias.value, 10);
        
        const realDia = hDia * (1 - abs);
        const mesHoras = realDia * dUteis;
        
        valHoras.textContent = hDia.toFixed(1) + 'h';
        valAbs.textContent = Math.round(abs * 100) + '%';
        valDias.textContent = dUteis + 'd';
        
        calcReal.textContent = realDia.toFixed(1) + 'h';
        calcMes.textContent = mesHoras.toFixed(1) + 'h';
    }
    
    [inputHoras, inputAbs, inputDias].forEach(input => {
        if (input) input.addEventListener('input', updateModalCalculations);
    });
    
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            modal.style.display = 'none';
        });
    }
    
    // Close modal on click outside content
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.style.display = 'none';
        }
    });
    
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            const respName = document.getElementById('modal-param-target-resp').value;
            if (respName) {
                const resp = state.responsaveis.find(r => r.name === respName);
                if (resp) {
                    if (!podeEditarArea(resp.area)) {
                        alert(`Acesso negado: Você só pode restaurar parâmetros de responsáveis da sua equipe (${currentUser.assignedTeam}).`);
                        return;
                    }
                    resp.horasDia = null;
                    resp.absenteismo = null;
                    resp.diasUteis = null;
                    saveState();
                    updateCalculations();
                    updateBalancingCalculations();
                    renderReviewTable();
                    renderCadastrosView();
                }
            }
            modal.style.display = 'none';
        });
    }
    
    if (saveBtn) {
        saveBtn.addEventListener('click', () => {
            const respName = document.getElementById('modal-param-target-resp').value;
            const hDia = parseFloat(inputHoras.value);
            const abs = parseFloat(inputAbs.value);
            const dUteis = parseInt(inputDias.value, 10);
            const respEmailInput = document.getElementById('modal-input-resp-email');
            const respEmail = respEmailInput ? respEmailInput.value.trim() : '';
            
            if (!respName) {
                // Editing global defaults - ADMIN ONLY
                if (!verificarPermissao('ADMIN')) {
                    alert('Acesso negado: Apenas administradores podem alterar os parâmetros padrão globais.');
                    return;
                }
                state.params.horasDia = hDia;
                state.params.absenteismo = abs;
                state.params.diasUteis = dUteis;
            } else {
                // Editing responsible overrides
                if (!verificarPermissao('OPERADOR')) { alert('Acesso negado: Perfil OPERADOR ou ADMIN necessário.'); return; }
                const resp = state.responsaveis.find(r => r.name === respName);
                if (resp) {
                    if (!podeEditarArea(resp.area)) {
                        alert(`Acesso negado: Você só pode configurar a capacidade de responsáveis da sua equipe (${currentUser.assignedTeam}).`);
                        return;
                    }
                    resp.horasDia = hDia;
                    resp.absenteismo = abs;
                    resp.diasUteis = dUteis;
                    resp.email = respEmail;
                }
            }
            
            saveState();
            refreshCurrentUserAssignedTeam();
            aplicarPerfilDeAcesso();
            updateCalculations();
            updateBalancingCalculations();
            renderReviewTable();
            renderCadastrosView();
            modal.style.display = 'none';
        });
    }
}

function openCapacityModal(respName = '') {
    const modal = document.getElementById('modal-parameters');
    if (!modal) return;
    
    if (!respName) {
        if (!verificarPermissao('ADMIN')) {
            alert('Acesso negado: Apenas administradores podem configurar os parâmetros padrão globais.');
            return;
        }
    } else {
        const resp = state.responsaveis.find(r => r.name === respName);
        if (resp && !podeEditarArea(resp.area)) {
            alert(`Acesso negado: Você só pode configurar a capacidade de responsáveis da sua equipe (${currentUser.assignedTeam}).`);
            return;
        }
    }
    
    const title = document.getElementById('modal-param-title');
    const clearBtn = document.getElementById('btn-modal-param-clear');
    const targetInput = document.getElementById('modal-param-target-resp');
    const emailGroup = document.getElementById('modal-resp-email-group');
    const emailInput = document.getElementById('modal-input-resp-email');
    
    const inputHoras = document.getElementById('modal-input-horas-dia');
    const inputAbs = document.getElementById('modal-input-absenteismo');
    const inputDias = document.getElementById('modal-input-dias-uteis');
    
    const lblHoras = document.getElementById('modal-lbl-horas-dia-pattern');
    const lblAbs = document.getElementById('modal-lbl-abs-pattern');
    const lblDias = document.getElementById('modal-lbl-dias-pattern');
    
    targetInput.value = respName;
    
    if (!respName) {
        // Global defaults mode
        title.innerHTML = '<i class="fa-solid fa-sliders"></i> Parâmetros Padrão de Capacidade';
        if (clearBtn) clearBtn.style.display = 'none';
        if (emailGroup) emailGroup.style.display = 'none';
        
        inputHoras.value = state.params.horasDia;
        inputAbs.value = state.params.absenteismo;
        inputDias.value = state.params.diasUteis;
        
        [lblHoras, lblAbs, lblDias].forEach(lbl => {
            if (lbl) lbl.style.display = 'none';
        });
    } else {
        // Responsible overrides mode
        title.innerHTML = `<i class="fa-solid fa-user-tie"></i> Capacidade - ${escapeHtml(respName)}`;
        if (clearBtn) clearBtn.style.display = 'inline-flex';
        if (emailGroup) emailGroup.style.display = 'flex';
        
        const resp = state.responsaveis.find(r => r.name === respName);
        if (resp) {
            if (emailInput) emailInput.value = resp.email || '';
            inputHoras.value = resp.horasDia !== null && resp.horasDia !== undefined ? resp.horasDia : state.params.horasDia;
            inputAbs.value = resp.absenteismo !== null && resp.absenteismo !== undefined ? resp.absenteismo : state.params.absenteismo;
            inputDias.value = resp.diasUteis !== null && resp.diasUteis !== undefined ? resp.diasUteis : state.params.diasUteis;
        } else {
            if (emailInput) emailInput.value = '';
        }
        
        if (lblHoras) {
            lblHoras.textContent = `Padrão Global: ${state.params.horasDia.toFixed(1)}h`;
            lblHoras.style.display = 'block';
        }
        if (lblAbs) {
            lblAbs.textContent = `Padrão Global: ${state.params.absenteismo}%`;
            lblAbs.style.display = 'block';
        }
        if (lblDias) {
            lblDias.textContent = `Padrão Global: ${state.params.diasUteis}d`;
            lblDias.style.display = 'block';
        }
    }
    
    // Trigger recalculation displays inside modal
    const valHoras = document.getElementById('modal-val-horas-dia');
    const valAbs = document.getElementById('modal-val-absenteismo');
    const valDias = document.getElementById('modal-val-dias-uteis');
    const calcReal = document.getElementById('modal-calc-real-dia');
    const calcMes = document.getElementById('modal-calc-mes');
    
    const hDia = parseFloat(inputHoras.value);
    const abs = parseFloat(inputAbs.value) / 100;
    const dUteis = parseInt(inputDias.value, 10);
    
    const realDia = hDia * (1 - abs);
    const mesHoras = realDia * dUteis;
    
    valHoras.textContent = hDia.toFixed(1) + 'h';
    valAbs.textContent = Math.round(abs * 100) + '%';
    valDias.textContent = dUteis + 'd';
    calcReal.textContent = realDia.toFixed(1) + 'h';
    calcMes.textContent = mesHoras.toFixed(1) + 'h';
    
    modal.style.display = 'flex';
}

// ============================================================
// ACCESS CONTROL VIEW - GESTÃO DE PERFIS DE USUÁRIO
// ============================================================

const SETUP_SQL = `-- ============================================================
-- SCRIPT DE CONFIGURAÇÃO DE SEGURANÇA E RLS NO SUPABASE (POSTGRESQL)
-- Execute no SQL Editor do Supabase para aplicar as regras de banco:
-- ============================================================

-- 1. TABELA DE PERFIS DE USUÁRIO (PROFILES)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT UNIQUE,
  nome TEXT,
  perfil TEXT DEFAULT 'CONSULTA' CHECK (perfil IN ('ADMIN', 'OPERADOR', 'CONSULTA')),
  assigned_team TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Funções auxiliares de checagem de permissão
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND perfil = 'ADMIN'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_user_assigned_team()
RETURNS TEXT AS $$
DECLARE
  v_team TEXT;
BEGIN
  SELECT assigned_team INTO v_team FROM public.profiles WHERE id = auth.uid();
  RETURN v_team;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Políticas para public.profiles
CREATE POLICY "Perfis visíveis para todos os autenticados"
  ON public.profiles FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Admins e o próprio usuário podem atualizar perfis"
  ON public.profiles FOR UPDATE
  USING (
    auth.uid() = id
    OR public.is_admin()
  );

-- Trigger para registrar perfil ao criar usuário no Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, nome, perfil, assigned_team)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'nome', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'perfil', 'CONSULTA'),
    NEW.raw_user_meta_data->>'assigned_team'
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 2. POLÍTICAS RLS PARA TABELAS RELACIONAIS (EQUIPES, RESPONSÁVEIS, ATIVIDADES)
-- ============================================================

-- A) TABELA DE EQUIPES: Apenas ADMIN pode criar/editar/excluir
CREATE TABLE IF NOT EXISTS public.equipes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  nome TEXT UNIQUE NOT NULL,
  gerencia TEXT,
  diretoria TEXT,
  coordenador TEXT,
  coordenador_email TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.equipes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "equipes_select_policy" ON public.equipes FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "equipes_insert_policy" ON public.equipes FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY "equipes_update_policy" ON public.equipes FOR UPDATE USING (public.is_admin());
CREATE POLICY "equipes_delete_policy" ON public.equipes FOR DELETE USING (public.is_admin());

-- B) TABELA DE RESPONSÁVEIS: OPERADOR só pode alterar sua própria equipe
CREATE TABLE IF NOT EXISTS public.responsaveis (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT,
  area_name TEXT NOT NULL,
  horas_dia NUMERIC(4,2),
  absenteismo NUMERIC(5,2),
  dias_uteis INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.responsaveis ENABLE ROW LEVEL SECURITY;

CREATE POLICY "responsaveis_select_policy" ON public.responsaveis FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "responsaveis_insert_policy" ON public.responsaveis FOR INSERT WITH CHECK (
  public.is_admin() OR (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND perfil = 'OPERADOR')
    AND area_name = public.get_user_assigned_team()
  )
);
CREATE POLICY "responsaveis_update_policy" ON public.responsaveis FOR UPDATE USING (
  public.is_admin() OR (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND perfil = 'OPERADOR')
    AND area_name = public.get_user_assigned_team()
  )
);
CREATE POLICY "responsaveis_delete_policy" ON public.responsaveis FOR DELETE USING (
  public.is_admin() OR (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND perfil = 'OPERADOR')
    AND area_name = public.get_user_assigned_team()
  )
);

-- C) TABELA DE ATIVIDADES: OPERADOR só pode inserir/editar/deletar atividades da sua equipe
CREATE TABLE IF NOT EXISTS public.atividades (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  area_name TEXT NOT NULL,
  responsavel TEXT,
  produto TEXT,
  is_rpa BOOLEAN DEFAULT false,
  volume NUMERIC(10,2),
  minutos NUMERIC(10,2) DEFAULT 0,
  qtd_execucao NUMERIC(10,2),
  backlog_volume NUMERIC(10,2),
  review_status TEXT DEFAULT 'Manter',
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.atividades ENABLE ROW LEVEL SECURITY;

CREATE POLICY "atividades_select_policy" ON public.atividades FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "atividades_insert_policy" ON public.atividades FOR INSERT WITH CHECK (
  public.is_admin() OR (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND perfil = 'OPERADOR')
    AND area_name = public.get_user_assigned_team()
  )
);
CREATE POLICY "atividades_update_policy" ON public.atividades FOR UPDATE USING (
  public.is_admin() OR (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND perfil = 'OPERADOR')
    AND area_name = public.get_user_assigned_team()
  )
);
CREATE POLICY "atividades_delete_policy" ON public.atividades FOR DELETE USING (
  public.is_admin() OR (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND perfil = 'OPERADOR')
    AND area_name = public.get_user_assigned_team()
  )
);`;

async function renderAccessControlView() {
    const client = getSupabase();

    const loadingEl = document.getElementById('access-control-loading');
    const wrapperEl = document.getElementById('access-control-table-wrapper');
    const emptyEl   = document.getElementById('access-control-empty');
    const setupInfo = document.getElementById('access-control-setup-info');
    const sqlBlock  = document.getElementById('access-control-sql-block');

    // Reset state
    if (loadingEl) loadingEl.style.display = 'block';
    if (wrapperEl) wrapperEl.style.display = 'none';
    if (emptyEl)   emptyEl.style.display = 'none';
    if (setupInfo) setupInfo.style.display = 'none';

    // Populate SQL block
    if (sqlBlock) sqlBlock.textContent = SETUP_SQL;

    if (!client) {
        if (loadingEl) loadingEl.style.display = 'none';
        if (setupInfo) setupInfo.style.display = 'block';
        return;
    }

    try {
        const { data: profiles, error } = await client
            .from('profiles')
            .select('id, email, nome, perfil, created_at')
            .order('created_at', { ascending: true });

        if (loadingEl) loadingEl.style.display = 'none';

        if (error) {
            // Table likely doesn't exist yet
            if (setupInfo) setupInfo.style.display = 'block';
            return;
        }

        if (!profiles || profiles.length === 0) {
            if (emptyEl) emptyEl.style.display = 'block';
            return;
        }

        // Update widgets
        const totalEl    = document.getElementById('widget-access-total');
        const adminEl    = document.getElementById('widget-access-admin');
        const operEl     = document.getElementById('widget-access-operador');
        const consultaEl = document.getElementById('widget-access-consulta');

        if (totalEl)    totalEl.textContent    = profiles.length;
        if (adminEl)    adminEl.textContent    = profiles.filter(p => p.perfil === 'ADMIN').length;
        if (operEl)     operEl.textContent     = profiles.filter(p => p.perfil === 'OPERADOR').length;
        if (consultaEl) consultaEl.textContent = profiles.filter(p => p.perfil === 'CONSULTA').length;

        // Render table
        const tbody = document.getElementById('access-control-table-body');
        if (!tbody) return;

        tbody.innerHTML = profiles.map(profile => {
            const isCurrentUser = profile.id === (window._authUserId || '');
            const date = profile.created_at
                ? new Date(profile.created_at).toLocaleDateString('pt-BR')
                : '-';

            const badgeClass = {
                'ADMIN':    'role-admin',
                'OPERADOR': 'role-operador',
                'CONSULTA': 'role-consulta'
            }[profile.perfil] || 'role-consulta';

            return `
            <tr ${isCurrentUser ? 'style="background: rgba(235,92,39,0.06);"' : ''}>
                <td>
                    <div style="display: flex; align-items: center; gap: 0.5rem;">
                        <i class="fa-solid fa-circle-user" style="color: var(--color-primary); font-size: 1.1rem;"></i>
                        <span style="font-weight: 500;">${escapeHtml(profile.nome || '-')}</span>
                        ${isCurrentUser ? '<span style="font-size:0.7rem; color: var(--color-primary); background: rgba(235,92,39,0.12); padding: 0.1rem 0.4rem; border-radius: 4px; margin-left: 0.25rem;">Você</span>' : ''}
                    </div>
                </td>
                <td style="color: var(--text-secondary); font-size: 0.85rem;">${escapeHtml(profile.email || '-')}</td>
                <td>
                    <select class="access-perfil-select" data-user-id="${profile.id}"
                        style="background: transparent; border: 1px solid var(--border-color); color: var(--text-primary); border-radius: 6px; padding: 0.3rem 0.6rem; font-size: 0.85rem; cursor: pointer;"
                        onchange="updateUserProfile('${profile.id}', this.value, this)">
                        <option value="ADMIN"    ${profile.perfil === 'ADMIN'    ? 'selected' : ''}>Admin</option>
                        <option value="OPERADOR" ${profile.perfil === 'OPERADOR' ? 'selected' : ''}>Operador</option>
                        <option value="CONSULTA" ${profile.perfil === 'CONSULTA' ? 'selected' : ''}>Consulta</option>
                    </select>
                </td>
                <td style="color: var(--text-muted); font-size: 0.82rem;">${date}</td>
            </tr>`;
        }).join('');

        if (wrapperEl) wrapperEl.style.display = 'block';

    } catch (err) {
        console.error('Erro ao buscar perfis:', err);
        if (loadingEl) loadingEl.style.display = 'none';
        if (setupInfo) setupInfo.style.display = 'block';
    }
}

async function updateUserProfile(userId, newPerfil, selectEl) {
    if (!verificarPermissao('ADMIN')) {
        alert('Acesso negado: Perfil ADMIN necessário.');
        if (selectEl && selectEl.dataset.originalValue) selectEl.value = selectEl.dataset.originalValue;
        return;
    }
    const client = getSupabase();
    if (!client) return;

    const origValue = selectEl ? selectEl.dataset.originalValue || selectEl.value : newPerfil;
    if (selectEl) {
        selectEl.disabled = true;
        selectEl.dataset.originalValue = selectEl.value;
    }

    try {
        const { error } = await client
            .from('profiles')
            .update({ perfil: newPerfil })
            .eq('id', userId);

        if (error) {
            alert('Erro ao atualizar perfil: ' + (error.message || 'Tente novamente.'));
            // Revert
            if (selectEl) selectEl.value = origValue;
        } else {
            // If the updated user is the current user, refresh their session
            if (userId === (window._authUserId || '')) {
                currentUser.perfil = newPerfil;
                aplicarPerfilDeAcesso();
            }
            // Refresh widgets
            renderAccessControlView();
        }
    } catch (err) {
        alert('Erro inesperado: ' + err.message);
        if (selectEl) selectEl.value = origValue;
    } finally {
        if (selectEl) selectEl.disabled = false;
    }
}

// RENDER AUTOMATIONS VIEW (QUADRO DE AUTOMAÇÕES & RPA)
function renderAutomationsView() {
    const tableBody = document.getElementById('rpa-table-body');
    const emptyState = document.getElementById('rpa-empty-state');
    const areaFilter = document.getElementById('filter-area-rpa') ? document.getElementById('filter-area-rpa').value : 'all';
    
    if (!tableBody) return;
    tableBody.innerHTML = '';
    
    // Populate area filter options for RPA view if needed
    const filterSelect = document.getElementById('filter-area-rpa');
    if (filterSelect) {
        const currentVal = filterSelect.value;
        filterSelect.innerHTML = `<option value="all">${t('opt_all_areas', 'Todas as Áreas')}</option>`;
        (state.teams || []).forEach(t => {
            const opt = document.createElement('option');
            opt.value = t;
            opt.textContent = t;
            if (t === currentVal) opt.selected = true;
            filterSelect.appendChild(opt);
        });
    }
    
    const rpaProcesses = (state.processes || []).filter(p => {
        if (!isRpaActivity(p)) return false;
        if (areaFilter !== 'all' && p.area !== areaFilter) return false;
        return true;
    });
    rpaProcesses.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));
    
    let totalRpaCount = 0;
    let totalRpaHours = 0;
    let totalRpaFtePct = 0;
    
    // Calculate stats over all RPA processes
    (state.processes || []).filter(p => isRpaActivity(p)).forEach(p => {
        totalRpaCount++;
        const isStopped = p.reviewStatus === 'Parar';
        const hasVolume = p.volume !== null && p.volume !== '';
        const multiplier = isStopped ? 0 : (hasVolume ? parseFloat(p.volume) : (p.qtdExecucao !== null && p.qtdExecucao !== '' ? parseFloat(p.qtdExecucao) : 0));
        const minutes = isStopped ? 0 : (p.minutos !== null && p.minutos !== '' ? parseFloat(p.minutos) : 0);
        const totalHours = (multiplier * minutes) / 60;
        
        const respParams = getResponsibleParams(p.responsavel);
        const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
        const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
        const ftePct = pHorasTrabalhoMes > 0 ? (totalHours / pHorasTrabalhoMes) * 100 : 0;
        
        totalRpaHours += totalHours;
        totalRpaFtePct += ftePct;
    });
    
    const totalCount = (state.processes || []).length;
    const totalFtePct = (state.processes || []).reduce((acc, p) => {
        const isStopped = p.reviewStatus === 'Parar';
        const hasVolume = p.volume !== null && p.volume !== '';
        const multiplier = isStopped ? 0 : (hasVolume ? parseFloat(p.volume) : (p.qtdExecucao !== null && p.qtdExecucao !== '' ? parseFloat(p.qtdExecucao) : 0));
        const minutes = isStopped ? 0 : (p.minutos !== null && p.minutos !== '' ? parseFloat(p.minutos) : 0);
        const totalHours = (multiplier * minutes) / 60;
        const respParams = getResponsibleParams(p.responsavel);
        const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
        const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
        return acc + (pHorasTrabalhoMes > 0 ? (totalHours / pHorasTrabalhoMes) * 100 : 0);
    }, 0);
    
    const totalRpaFteDec = totalRpaFtePct / 100;
    const pctRpaCount = totalCount > 0 ? (totalRpaCount / totalCount * 100) : 0;
    const pctRpaFte = totalFtePct > 0 ? (totalRpaFtePct / totalFtePct * 100) : 0;
    
    const elViewCount = document.getElementById('rpa-view-total-count');
    if (elViewCount) elViewCount.textContent = totalRpaCount;
    const elViewCountSub = document.getElementById('rpa-view-total-count-sub');
    if (elViewCountSub) elViewCountSub.textContent = `${pctRpaCount.toFixed(1)}% ${t('kpi_of_activities', 'das atividades')}`;
    
    const elViewFte = document.getElementById('rpa-view-total-fte');
    if (elViewFte) elViewFte.textContent = totalRpaFteDec.toFixed(2);
    const elViewFteSub = document.getElementById('rpa-view-total-fte-sub');
    if (elViewFteSub) elViewFteSub.textContent = `${pctRpaFte.toFixed(1)}% ${t('kpi_of_capacity_total', 'do capacity total')}`;
    
    const elViewHours = document.getElementById('rpa-view-total-hours');
    if (elViewHours) elViewHours.textContent = totalRpaHours.toFixed(1) + 'h';
    
    if (rpaProcesses.length === 0) {
        const rpaTableEl = document.getElementById('rpa-table');
        if (rpaTableEl) rpaTableEl.style.display = 'none';
        if (emptyState) emptyState.style.display = 'block';
        return;
    }
    
    const rpaTableEl = document.getElementById('rpa-table');
    if (rpaTableEl) rpaTableEl.style.display = 'table';
    if (emptyState) emptyState.style.display = 'none';
    
    rpaProcesses.forEach(proc => {
        const isStopped = proc.reviewStatus === 'Parar';
        const hasVolume = proc.volume !== null && proc.volume !== '';
        const multiplier = isStopped ? 0 : (hasVolume ? parseFloat(proc.volume) : (proc.qtdExecucao !== null && proc.qtdExecucao !== '' ? parseFloat(proc.qtdExecucao) : 0));
        const minutes = isStopped ? 0 : (proc.minutos !== null && proc.minutos !== '' ? parseFloat(proc.minutos) : 0);
        const totalHours = (multiplier * minutes) / 60;
        
        const respParams = getResponsibleParams(proc.responsavel);
        const pHorasRealDia = respParams.horasDia * (1 - respParams.absenteismo / 100);
        const pHorasTrabalhoMes = pHorasRealDia * respParams.diasUteis;
        const ftePct = pHorasTrabalhoMes > 0 ? (totalHours / pHorasTrabalhoMes) * 100 : 0;
        const fteDec = ftePct / 100;
        
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>
                <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                    <span style="font-weight: 600; color: var(--text-primary);">${escapeHtml(proc.name)}</span>
                    <span style="font-size: 0.72rem; padding: 0.15rem 0.45rem; border-radius: 12px; background: rgba(139, 92, 246, 0.15); color: #a78bfa; border: 1px solid rgba(139, 92, 246, 0.3); font-weight: 600;"><i class="fa-solid fa-robot" style="font-size: 0.65rem; margin-right: 0.25rem;"></i>RPA</span>
                </div>
            </td>
            <td>
                <span class="badge-area" style="font-size: 0.85rem; padding: 0.25rem 0.5rem; border-radius: 4px; background: rgba(235, 92, 39, 0.08); color: var(--color-primary); border: 1px solid rgba(235, 92, 39, 0.15);">${escapeHtml(proc.area || t('lbl_no_team', 'Sem Equipe'))}</span>
            </td>
            <td>
                <span style="font-size: 0.9rem; color: var(--text-secondary);">${escapeHtml(proc.responsavel || t('lbl_no_resp', 'Sem Responsável'))}</span>
            </td>
            <td>
                <span style="font-size: 0.9rem; color: var(--text-primary);">${escapeHtml(proc.produto || '-')}</span>
            </td>
            <td class="admin-only">
                <div style="display: flex; flex-direction: column;">
                    <span style="font-weight: 700; color: #a78bfa;">${fteDec.toFixed(2)} FTE (${ftePct.toFixed(2)}%)</span>
                    <span style="font-size: 0.75rem; color: var(--text-muted);">${totalHours.toFixed(1)}h/mês</span>
                </div>
            </td>
        `;
        tableBody.appendChild(tr);
    });
}

// ============================================================
// REDIMENSIONAMENTO / WFM CAPACITY ENGINE
// ============================================================

// ERLANG B FORMULA (Loss Probability)
function erlangB(m, A) {
    if (A <= 0 || m <= 0) return 1.0;
    let invB = 1.0;
    for (let i = 1; i <= m; i++) {
        invB = 1.0 + (i / A) * invB;
    }
    return 1.0 / invB;
}

// ERLANG C FORMULA (Waiting Probability Pw)
function erlangCPw(m, A) {
    if (A <= 0) return 0.0;
    if (m <= A) return 1.0; // Instability: traffic exceeds server count
    const B = erlangB(m, A);
    const denom = m - A * (1.0 - B);
    if (denom <= 0) return 1.0;
    const pw = (m * B) / denom;
    return Math.min(1.0, Math.max(0.0, pw));
}

// ERLANG C SERVICE LEVEL (Fraction of calls answered within targetWait seconds)
function erlangCServiceLevel(m, A, targetWait, tma) {
    if (A <= 0) return 1.0;
    if (m <= A) return 0.0;
    const pw = erlangCPw(m, A);
    const exponent = - (m - A) * (targetWait / tma);
    return Math.max(0.0, Math.min(1.0, 1.0 - pw * Math.exp(exponent)));
}

// FIND MINIMUM AGENTS LOGGED TO MEET SLA ITERATIVELY
function findMinAgentsErlangC(A, targetSL, targetWait, tma) {
    if (A <= 0) return 0;
    const target = (targetSL || 80) / 100.0;
    let m = Math.max(1, Math.ceil(A));
    // Garante estabilidade da fila (m > A)
    if (m <= A) m += 1;

    const maxIteracoes = 10000;
    for (let i = 0; i < maxIteracoes; i++) {
        const sl = erlangCServiceLevel(m, A, targetWait, tma);
        if (sl >= target) {
            return m;
        }
        m++;
    }
    return m;
}

// MOTOR UNIFICADO DE DIMENSIONAMENTO DE PAs (VOZ E CHAT - ERLANG C + EFICIÊNCIA DE TELAS)
function calcularDimensionamentoPAs(params) {
    const canal = params.canal === 'CHAT' ? 'CHAT' : 'VOZ';
    const volBase = Math.max(0, parseFloat(params.volBase) || 0);
    const aumentoPctChamadas = parseFloat(params.aumentoPctChamadas) || 0;
    const aumentoFactor = 1.0 + (aumentoPctChamadas / 100.0);
    const volEfetivo = Math.round(volBase * aumentoFactor);

    const abandonoMax = parseFloat(params.abandonoMax) || 3.5;
    let volAtendidas;
    if (params.volAtendidasManual !== undefined && params.volAtendidasManual !== null && !isNaN(params.volAtendidasManual) && params.volAtendidasManual >= 0) {
        volAtendidas = Math.round(parseFloat(params.volAtendidasManual));
    } else {
        volAtendidas = Math.round(volEfetivo * (1.0 - (abandonoMax / 100.0)));
    }

    const dmmPct = (parseFloat(params.dmmPercent) || 5.62) / 100.0;
    const hmmPct = (parseFloat(params.hmmPercent) || 9.70) / 100.0;
    const rawVolDMM = volEfetivo * dmmPct;
    const volDMM = Math.floor(rawVolDMM);
    const rawVolHMM = rawVolDMM * hmmPct;
    const volHMM = Math.round(rawVolHMM);

    const tma = Math.max(1, parseFloat(params.tma) || 480);
    const lambda = rawVolHMM / 3600.0;
    const A = lambda * tma;
    const erlang = Math.round(A);

    const targetSL = parseFloat(params.targetSL) || 80;
    const targetWait = parseFloat(params.targetWait) || 20;

    let m = 0;
    let achievedSL = 1.0;
    let pw = 0.0;

    if (rawVolHMM > 0 && A > 0) {
        m = findMinAgentsErlangC(A, targetSL, targetWait, tma);
        achievedSL = erlangCServiceLevel(m, A, targetWait, tma);
        pw = erlangCPw(m, A);
    }

    // Simultaneidade ponderada: 1ª tela = 100%, cada tela adicional aplica eficienciaTelaAdicional (%)
    const telasInput = params.telas !== undefined ? params.telas : params.telasChat;
    const telasBrutas = Math.max(1, parseFloat(telasInput) || 1);
    const eficienciaTelaAdicional = (params.eficienciaTelaAdicional !== undefined && params.eficienciaTelaAdicional !== null && !isNaN(params.eficienciaTelaAdicional))
        ? Math.min(100, Math.max(1, parseFloat(params.eficienciaTelaAdicional)))
        : 65.0;
    const capacidadeRealTelas = telasBrutas > 1
        ? 1 + (telasBrutas - 1) * (eficienciaTelaAdicional / 100.0)
        : 1;

    const sLanche = parseFloat(params.shrinkageLanche) || 10.5;
    const sTreino = parseFloat(params.shrinkageTreinamento) || 4.0;
    const sFb = parseFloat(params.shrinkageFeedback) || 1.5;
    const sNR17 = parseFloat(params.shrinkageNR17) || 17.0;
    const totalShrinkPct = sLanche + sTreino + sFb + sNR17;
    const dispEfetiva = Math.max(0.01, 1.0 - (sNR17 / 100.0));

    const pas = dispEfetiva > 0 ? Math.ceil((m / capacidadeRealTelas) / dispEfetiva) : 0;
    const ajuste = parseFloat(params.ajusteManualPA) || 0;
    const paContratada = Math.max(0, pas + ajuste);

    const turnosPorPA = Math.max(1, parseFloat(params.turnosPorPA) || 2);
    const diasUteis = Math.max(1, parseFloat(params.diasUteis) || 21);
    const totalPosicoesDia = paContratada * turnosPorPA * diasUteis;
    const chamadasPorOperadorDia = totalPosicoesDia > 0 ? Number((volAtendidas / totalPosicoesDia).toFixed(2)) : 0;
    const chamadasOp = Math.round(chamadasPorOperadorDia);

    return {
        volBase,
        volEfetivo,
        volAtendidas,
        dmmPct: dmmPct * 100,
        hmmPct: hmmPct * 100,
        rawVolDMM,
        rawVolHMM,
        volDMM,
        volHMM,
        erlang,
        lambda,
        A,
        m,
        agentesLogadosSlots: m,
        telas: Number(capacidadeRealTelas.toFixed(2)),
        telasBrutas,
        eficienciaTelaAdicional,
        capacidadeRealTelas: Number(capacidadeRealTelas.toFixed(2)),
        achievedSL: achievedSL * 100,
        slaAtingidoPct: Number((achievedSL * 100).toFixed(2)),
        pw: pw * 100,
        probabilidadeEsperaPct: Number((pw * 100).toFixed(2)),
        sLanche,
        sTreino,
        sFb,
        sNR17,
        totalShrinkPct,
        totalShrinkPctInformativo: Number(totalShrinkPct.toFixed(2)),
        dispEfetiva: dispEfetiva * 100,
        dispEfetivaPct: Number((dispEfetiva * 100).toFixed(2)),
        pas,
        pasNecessarias: pas,
        ajuste,
        paContratada,
        chamadasOp,
        chamadasPorOperadorDia
    };
}

// MOTOR 1: N1 VOZ
function calcSizingN1Voz(p) {
    return calcularDimensionamentoPAs({
        canal: 'VOZ',
        volBase: p.volumeMensalVoz,
        aumentoPctChamadas: p.aumentoPctChamadas,
        volAtendidasManual: p.volAtendidas,
        abandonoMax: p.abandonoMax,
        dmmPercent: p.dmmPercent,
        hmmPercent: p.hmmPercent,
        tma: p.tmaVoz,
        targetWait: p.tmeMax,
        targetSL: p.slaMeta,
        telas: p.telasVoz !== undefined ? p.telasVoz : 1.0,
        eficienciaTelaAdicional: p.eficienciaTelaAdicionalVoz !== undefined ? p.eficienciaTelaAdicionalVoz : 65.0,
        shrinkageNR17: p.shrinkageNR17,
        shrinkageLanche: p.shrinkageLanche,
        shrinkageTreinamento: p.shrinkageTreinamento,
        shrinkageFeedback: p.shrinkageFeedback,
        ajusteManualPA: p.ajusteVoz,
        turnosPorPA: p.turnosPorPA || 2,
        diasUteis: p.diasUteisErlang || 21
    });
}

// MOTOR 2: N1 CHAT
function calcSizingN1Chat(p) {
    return calcularDimensionamentoPAs({
        canal: 'CHAT',
        volBase: p.volumeMensalChat,
        aumentoPctChamadas: p.aumentoPctChamadas,
        volAtendidasManual: p.volAtendidasChat,
        abandonoMax: p.abandonoMaxChat !== undefined ? p.abandonoMaxChat : p.abandonoMax,
        dmmPercent: p.dmmPercentChat !== undefined ? p.dmmPercentChat : p.dmmPercent,
        hmmPercent: p.hmmPercentChat !== undefined ? p.hmmPercentChat : p.hmmPercent,
        tma: p.tmaChat,
        targetWait: p.tmeMaxChat !== undefined ? p.tmeMaxChat : p.tmeMax,
        targetSL: p.slaMetaChat !== undefined ? p.slaMetaChat : p.slaMeta,
        telasChat: p.telasChat !== undefined ? p.telasChat : (p.telasSimultaneas || 1.0),
        eficienciaTelaAdicional: p.eficienciaTelaAdicional !== undefined ? p.eficienciaTelaAdicional : 65.0,
        shrinkageNR17: p.shrinkageNR17Chat !== undefined ? p.shrinkageNR17Chat : p.shrinkageNR17,
        shrinkageLanche: p.shrinkageLancheChat !== undefined ? p.shrinkageLancheChat : p.shrinkageLanche,
        shrinkageTreinamento: p.shrinkageTreinamentoChat !== undefined ? p.shrinkageTreinamentoChat : p.shrinkageTreinamento,
        shrinkageFeedback: p.shrinkageFeedbackChat !== undefined ? p.shrinkageFeedbackChat : p.shrinkageFeedback,
        ajusteManualPA: p.ajusteChat,
        turnosPorPA: p.turnosPorPA || 2,
        diasUteis: p.diasUteisErlang || 21
    });
}

// MOTOR 3: N2 BACKOFFICE (OFFLINE)
function calcSizingN2Backoffice(p) {
    const aumentoFactor = 1.0 + ((parseFloat(p.aumentoPctChamadas) || 0) / 100.0);
    const volBase = Math.max(0, parseFloat(p.volumeMensalBO) || 0);
    const volEfetivo = Math.round(volBase * aumentoFactor);
    
    // E8: Volume Dia = =E6/E7
    const diasUteis = Math.max(1, parseFloat(p.diasUteis) || 30);
    const volDiaExact = volEfetivo / diasUteis;
    const volDia = Math.round(volDiaExact);
    
    // E15: TMA em Segundos & E14: TMA Real em Minutos
    const tma = Math.max(1, parseFloat(p.tmaBO) || 600);
    const tmaRealMin = tma / 60.0;
    
    // E17: Carga Horária Nominal (minutos)
    const chNominalMin = parseFloat(p.cargaHorariaNominal) || 380;
    
    // E18: NR 17 (%) & E19: Carga Horária de trabalho (minutos)
    const nr17Pct = parseFloat(p.nr17BoPct) || 10.53;
    const nr17Ratio = (Math.abs(nr17Pct - 10.53) < 0.01 && chNominalMin === 380) ? (40.0 / 380.0) : (nr17Pct / 100.0);
    const pausasNR17Min = chNominalMin * nr17Ratio;
    const chTrabalhoMin = chNominalMin - pausasNR17Min;
    
    // E16: Dias de Atendimento & E20: Horas Mês
    const diasAtend = Math.max(1, parseFloat(p.diasAtendimento) || 30);
    const horasMesMin = chTrabalhoMin * diasAtend;
    
    // E21: Treinamento+FeedBack (%) & E22: Horas Produtivas (minutos)
    const treinFbPct = parseFloat(p.treinFbPct) || 6.47;
    const treinFbRatio = (Math.abs(treinFbPct - 6.47) < 0.01) ? (11.0 / 170.0) : (treinFbPct / 100.0);
    const treinFbMin = chTrabalhoMin * treinFbRatio;
    const horasProdutivasMin = chTrabalhoMin - treinFbMin;
    
    // E23: % deste tempo falando & E24: Carga Horária de trabalho Efetivo (minutos/segundos)
    const eficienciaPct = (parseFloat(p.eficienciaOcupacao) || 70.0) / 100.0;
    const chEfetivaMin = horasProdutivasMin * eficienciaPct;
    const chEfetivaSeg = chEfetivaMin * 60.0;
    
    // E9: Prod. Máx. Operador/Dia = =E24/E14
    const prodMaxDiaExact = tmaRealMin > 0 ? (chEfetivaMin / tmaRealMin) : 0;
    const prodMaxDia = Math.round(prodMaxDiaExact);
    
    // E10: PA's Necessárias = =ARREDONDAR.PARA.CIMA(E8/E9/2;0)
    let pas = 0;
    if (prodMaxDiaExact > 0 && volDiaExact > 0) {
        pas = Math.ceil((volDiaExact / prodMaxDiaExact) / 2);
    }
    
    // E11: Ajuste & E12: PA CONTRATADA = =E10+E11
    const ajuste = parseFloat(p.ajusteBo) || 0;
    const paContratada = Math.max(0, pas + ajuste);
    
    // E13: CHAMADAS / OPERADOR = =E8/(E12*2)
    const chamadasOp = paContratada > 0 ? Math.round(volDiaExact / (paContratada * 2)) : 0;
    
    const volAtendidas = (p.volAtendidasBO !== undefined && p.volAtendidasBO !== null && !isNaN(p.volAtendidasBO)) 
        ? Math.round(parseFloat(p.volAtendidasBO)) 
        : volEfetivo;
    
    return {
        volBase,
        volEfetivo,
        volAtendidas,
        diasUteis,
        volDia,
        prodMaxDia,
        pas,
        ajuste,
        paContratada,
        chamadasOp,
        tma,
        tmaRealMinFmt: minToHHMMSS(tma / 60),
        diasAtend,
        chNominalMin,
        chNominalFmt: minToHHMMSS(chNominalMin),
        nr17Pct,
        chTrabalhoMin,
        chTrabalhoFmt: minToHHMMSS(chTrabalhoMin),
        horasMesMin,
        horasMesFmt: minToHHMMSS(horasMesMin),
        treinFbPct,
        horasProdutivasMin,
        horasProdutivasFmt: minToHHMMSS(horasProdutivasMin),
        eficienciaPct: eficienciaPct * 100,
        chEfetivaMin,
        chEfetivaSeg,
        chEfetivoFmt: minToHHMMSS(chEfetivaMin)
    };
}

// HELPER: MINUTES TO HH:MM:SS
function minToHHMMSS(min) {
    if (isNaN(min) || min < 0) return '00:00:00';
    const totalSec = Math.round(min * 60);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// MONTH LOCK & VERSIONING
function isSizingMonthLocked(mesKey) {
    if (!mesKey || !/^\d{4}-\d{2}$/.test(mesKey)) return false;
    
    // Se o mês estiver explicitamente desbloqueado para ajustes pelo usuário, não está travado
    if (state.sizingUnlockedMonths && state.sizingUnlockedMonths[mesKey]) {
        return false;
    }
    
    // Se o mês estiver confirmado oficialmente, está travado
    if (state.sizingConfirmedMonths && state.sizingConfirmedMonths[mesKey]) {
        return true;
    }
    
    const allMonths = Object.keys(state.sizingHistory || {}).filter(m => m >= '2026-11');
    if (state.sizingCurrentMonth && state.sizingCurrentMonth >= '2026-11') {
        allMonths.push(state.sizingCurrentMonth);
    }
    const validMonths = Array.from(new Set(allMonths.filter(m => /^\d{4}-\d{2}$/.test(m)))).sort();
    if (validMonths.length === 0) return false;
    const latestMonth = validMonths[validMonths.length - 1];
    // Qualquer mês anterior ao mês mais recente projetado fica travado como histórico
    return mesKey < latestMonth;
}

const MONTH_NAMES_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
function formatMonthName(mesKey) {
    if (!mesKey || !/^\d{4}-\d{2}$/.test(mesKey)) return mesKey || 'Mês';
    const [y, m] = mesKey.split('-').map(Number);
    return `${MONTH_NAMES_SHORT[(m - 1) % 12]}/${String(y).slice(-2)}`;
}
function getMonthOnly(mesKey) {
    if (!mesKey || !/^\d{4}-\d{2}$/.test(mesKey)) return 'Jan';
    const m = parseInt(mesKey.split('-')[1], 10);
    return MONTH_NAMES_SHORT[(m - 1) % 12] || 'Jan';
}

function onSizingMonthSelect(mesKey) {
    if (!mesKey) return;
    
    // Salva o snapshot do mês que estava ativo somente se ele não estiver travado
    if (!isSizingMonthLocked(state.sizingCurrentMonth)) {
        saveCurrentSizingMonthSnapshot();
    }
    
    state.sizingCurrentMonth = mesKey;
    state.sizingParams.mesReferencia = mesKey;
    
    if (state.sizingHistory && state.sizingHistory[mesKey]) {
        state.sizingParams = Object.assign({}, state.sizingParams, state.sizingHistory[mesKey]);
    }
    
    renderSizingView();
    showToast(`Projeção de ${formatMonthName(mesKey)} carregada!`, 'info', 2000);
}

let _sizingSyncBadgeTimer = null;
function flashSizingSyncBadge() {
    const badge = document.getElementById('sizing-sync-badge');
    if (!badge) return;
    badge.style.display = 'inline-flex';
    badge.style.opacity = '1';
    badge.style.transition = 'opacity 0.2s ease';
    if (_sizingSyncBadgeTimer) clearTimeout(_sizingSyncBadgeTimer);
    _sizingSyncBadgeTimer = setTimeout(() => {
        if (badge) {
            badge.style.transition = 'opacity 0.4s ease';
            badge.style.opacity = '0';
            setTimeout(() => {
                if (badge && badge.style.opacity === '0') badge.style.display = 'none';
            }, 400);
        }
    }, 1500);
}

function saveCurrentSizingMonthSnapshot() {
    if (!state.sizingHistory) state.sizingHistory = {};
    const mesKey = state.sizingCurrentMonth || state.sizingParams.mesReferencia || '2026-11';
    state.sizingHistory[mesKey] = Object.assign({}, state.sizingParams, {
        mesReferencia: mesKey,
        dataAtualizacao: new Date().toISOString()
    });
    saveState();
    flashSizingSyncBadge();
}

// CONFIRMAÇÃO OFICIAL DE PROJEÇÃO DE DEMANDA
function openConfirmProjectionModal() {
    const curMonth = state.sizingCurrentMonth || '2026-11';
    
    const titleEl = document.getElementById('modal-confirm-proj-month-name');
    if (titleEl) {
        titleEl.textContent = formatMonthName(curMonth);
    }
    
    // Lê os valores finais calculados diretamente dos widgets
    const vozVal = document.getElementById('widget-sizing-pas-voz')?.textContent || '0';
    const chatVal = document.getElementById('widget-sizing-pas-chat')?.textContent || '0';
    const boVal = document.getElementById('widget-sizing-pas-bo')?.textContent || '0';
    const totalVal = document.getElementById('widget-sizing-total-pas')?.textContent || '0';
    
    const elVoz = document.getElementById('modal-confirm-summary-voz');
    const elChat = document.getElementById('modal-confirm-summary-chat');
    const elBO = document.getElementById('modal-confirm-summary-bo');
    const elTotal = document.getElementById('modal-confirm-summary-total');
    
    if (elVoz) elVoz.textContent = vozVal;
    if (elChat) elChat.textContent = chatVal;
    if (elBO) elBO.textContent = boVal;
    if (elTotal) elTotal.textContent = totalVal;
    
    const modal = document.getElementById('modal-confirm-sizing-projection');
    if (modal) modal.style.display = 'flex';
}

function closeConfirmProjectionModal() {
    const modal = document.getElementById('modal-confirm-sizing-projection');
    if (modal) modal.style.display = 'none';
}

function confirmSizingProjection() {
    const curMonth = state.sizingCurrentMonth || '2026-11';
    
    if (!state.sizingConfirmedMonths) state.sizingConfirmedMonths = {};
    const confirmedUser = (typeof currentUser !== 'undefined' && currentUser && (currentUser.nome || currentUser.email)) 
        ? (currentUser.nome || currentUser.email) 
        : 'Operador';
        
    state.sizingConfirmedMonths[curMonth] = {
        confirmedAt: new Date().toISOString(),
        confirmedBy: confirmedUser
    };
    
    // Salva o snapshot definitivo com o registro de confirmação
    saveCurrentSizingMonthSnapshot();
    
    closeConfirmProjectionModal();
    renderSizingView();
    showToast(`Projeção de ${formatMonthName(curMonth)} confirmada e travada oficialmente!`, 'success', 3500);
    
    // Encadeia automaticamente a abertura para criação da projeção subsequente
    setTimeout(() => {
        openNewSizingModal();
    }, 450);
}

function openNewSizingModal() {
    // Considera apenas meses a partir de 2026-11
    const allMonths = Object.keys(state.sizingHistory || {}).filter(m => m >= '2026-11');
    if (state.sizingCurrentMonth && state.sizingCurrentMonth >= '2026-11') {
        allMonths.push(state.sizingCurrentMonth);
    }
    const validMonths = Array.from(new Set(allMonths.filter(m => /^\d{4}-\d{2}$/.test(m)))).sort();
    const latest = validMonths.length > 0 ? validMonths[validMonths.length - 1] : '2026-11';
    
    const [y, m] = latest.split('-').map(Number);
    let nextM = m + 1;
    let nextY = y;
    if (nextM > 12) {
        nextM = 1;
        nextY += 1;
    }
    const defNext = `${nextY}-${String(nextM).padStart(2, '0')}`;
    
    const inputEl = document.getElementById('modal-input-new-sizing-month');
    if (inputEl) {
        inputEl.value = defNext;
        inputEl.min = '2026-11';
    }
    
    const tipEl = document.getElementById('modal-tip-new-sizing-month');
    if (tipEl) {
        tipEl.innerHTML = `Próximo mês sugerido: <strong>${formatMonthName(defNext)}</strong> (subsequente a ${formatMonthName(latest)})`;
    }
    
    const modal = document.getElementById('modal-new-sizing-projection');
    if (modal) modal.style.display = 'flex';
}

function closeNewSizingModal() {
    const modal = document.getElementById('modal-new-sizing-projection');
    if (modal) modal.style.display = 'none';
}

function confirmNewSizingMonth() {
    const inputEl = document.getElementById('modal-input-new-sizing-month');
    const mesKey = inputEl ? inputEl.value.trim() : '';
    if (!/^\d{4}-\d{2}$/.test(mesKey)) {
        showToast('Selecione um mês válido (formato AAAA-MM)!', 'warning', 3000);
        return;
    }
    if (mesKey < '2026-11') {
        showToast('O sistema só aceita projeções a partir de Novembro/2026!', 'warning', 3000);
        return;
    }
    
    if (state.sizingHistory && state.sizingHistory[mesKey]) {
        showToast(`Projeção para ${formatMonthName(mesKey)} já existe no histórico!`, 'info', 3000);
        closeNewSizingModal();
        onSizingMonthSelect(mesKey);
        return;
    }
    
    // Salva o snapshot do mês atual antes de alternar para o novo
    saveCurrentSizingMonthSnapshot();
    
    // Cria novo mês clonando parâmetros vigentes como base editável
    if (!state.sizingHistory) state.sizingHistory = {};
    state.sizingHistory[mesKey] = Object.assign({}, state.sizingParams, {
        mesReferencia: mesKey,
        dataCriacao: new Date().toISOString()
    });
    
    state.sizingCurrentMonth = mesKey;
    state.sizingParams = Object.assign({}, state.sizingHistory[mesKey]);
    saveState();
    
    closeNewSizingModal();
    renderSizingView();
    showToast(`Nova projeção criada para ${formatMonthName(mesKey)}!`, 'success', 3500);
}

function promptNewSizingMonth() {
    openNewSizingModal();
}

// ROLLBACK: DESCARTAR PROJEÇÃO VIGENTE (SE CRIADA POR ENGANO)
function openConfirmDiscardModal() {
    const curMonth = state.sizingCurrentMonth || '2026-11';
    if (curMonth <= '2026-11') {
        showToast('A projeção base de Novembro/2026 não pode ser descartada!', 'warning', 3000);
        return;
    }
    
    const allMonths = Object.keys(state.sizingHistory || {}).filter(m => m >= '2026-11');
    allMonths.push(curMonth);
    const sorted = Array.from(new Set(allMonths.filter(m => /^\d{4}-\d{2}$/.test(m)))).sort();
    const prevMonth = sorted.filter(m => m < curMonth).pop() || '2026-11';
    
    const descEl = document.getElementById('modal-discard-desc');
    if (descEl) {
        descEl.innerHTML = `Deseja realmente descartar a projeção de <strong>${formatMonthName(curMonth)}</strong>? Esta ação removerá os dados deste período.`;
    }
    const tipEl = document.getElementById('modal-discard-tip');
    if (tipEl) {
        tipEl.innerHTML = `A projeção de <strong>${formatMonthName(prevMonth)}</strong> voltará a ser a projeção vigente e será reaberta para edição.`;
    }
    
    const modal = document.getElementById('modal-confirm-discard-sizing');
    if (modal) modal.style.display = 'flex';
}

function closeConfirmDiscardModal() {
    const modal = document.getElementById('modal-confirm-discard-sizing');
    if (modal) modal.style.display = 'none';
}

function confirmDiscardSizingProjection() {
    const curMonth = state.sizingCurrentMonth || '2026-11';
    if (curMonth <= '2026-11') {
        closeConfirmDiscardModal();
        return;
    }
    
    // Remove do histórico, da confirmação e do rastreio de desbloqueio
    if (state.sizingHistory) {
        delete state.sizingHistory[curMonth];
    }
    if (state.sizingConfirmedMonths) {
        delete state.sizingConfirmedMonths[curMonth];
    }
    if (state.sizingUnlockedMonths) {
        delete state.sizingUnlockedMonths[curMonth];
    }
    
    // Identifica o novo mês vigente (último restante)
    const remaining = Object.keys(state.sizingHistory || {}).filter(m => m >= '2026-11').sort();
    const newActiveMonth = remaining.length > 0 ? remaining[remaining.length - 1] : '2026-11';
    
    state.sizingCurrentMonth = newActiveMonth;
    if (state.sizingHistory && state.sizingHistory[newActiveMonth]) {
        state.sizingParams = Object.assign({}, state.sizingHistory[newActiveMonth]);
    } else {
        state.sizingParams.mesReferencia = newActiveMonth;
    }
    saveState();
    
    closeConfirmDiscardModal();
    renderSizingView();
    showToast(`Projeção de ${formatMonthName(curMonth)} descartada. ${formatMonthName(newActiveMonth)} reaberto como vigente!`, 'success', 3500);
}

// DESBLOQUEIO CONTROLADO DE HISTÓRICO PARA AJUSTES
function unlockCurrentHistoricalMonth() {
    const curMonth = state.sizingCurrentMonth || '2026-11';
    if (!state.sizingUnlockedMonths) state.sizingUnlockedMonths = {};
    state.sizingUnlockedMonths[curMonth] = true;
    
    renderSizingView();
    showToast(`Projeção de ${formatMonthName(curMonth)} desbloqueada para ajustes!`, 'warning', 3000);
}

function relockCurrentHistoricalMonth() {
    const curMonth = state.sizingCurrentMonth || '2026-11';
    if (state.sizingUnlockedMonths) {
        delete state.sizingUnlockedMonths[curMonth];
    }
    // Salva o snapshot com os novos ajustes realizados
    saveCurrentSizingMonthSnapshot();
    
    renderSizingView();
    showToast(`Ajustes em ${formatMonthName(curMonth)} concluídos e protegidos!`, 'success', 3000);
}

// ACCORDION TOGGLER FOR SIZING TECHNICAL BREAKDOWN
function toggleSizingAccordion(accId) {
    const body = document.getElementById(`body-${accId}`);
    const arrow = document.getElementById(`arrow-${accId}`);
    if (!body) return;
    const isHidden = body.style.display === 'none' || (!body.style.display && getComputedStyle(body).display === 'none');
    body.style.display = isHidden ? 'block' : 'none';
    if (arrow) {
        if (isHidden) arrow.classList.add('open');
        else arrow.classList.remove('open');
    }
}

// RESTORE DEFAULT PARAMETERS
function resetSizingDefaults() {
    if (!confirm('Deseja realmente restaurar todos os parâmetros de dimensionamento para os valores padrão da planilha?')) {
        return;
    }
    
    state.sizingParams = {
        aumentoPctChamadas: 0,
        volumeMensalVoz: 19912,
        volAtendidas: 19215,
        tmaVoz: 480,
        slaMeta: 80,
        nsMinimo: 60,
        tmeMax: 20,
        abandonoMax: 3.5,
        dmmPercent: 5.62,
        hmmPercent: 9.7,
        shrinkageLanche: 10.5,
        shrinkageTreinamento: 4.0,
        shrinkageFeedback: 1.5,
        shrinkageNR17: 17.0,
        telasVoz: 1.0,
        eficienciaTelaAdicionalVoz: 65.0,
        ajusteVoz: 0,
        volumeMensalChat: 3000,
        volAtendidasChat: 2895,
        tmaChat: 480,
        slaMetaChat: 80,
        nsMinimoChat: 60,
        tmeMaxChat: 20,
        abandonoMaxChat: 3.5,
        telasSimultaneas: 1.0,
        telasChat: 1.0,
        eficienciaTelaAdicional: 65.0,
        turnosPorPA: 2,
        diasUteisErlang: 21,
        dmmPercentChat: 5.62,
        hmmPercentChat: 9.7,
        shrinkageLancheChat: 10.5,
        shrinkageTreinamentoChat: 4.0,
        shrinkageFeedbackChat: 1.5,
        shrinkageNR17Chat: 17.0,
        ajusteChat: 0,
        volumeMensalBO: 500,
        volAtendidasBO: 500,
        tmaBO: 600,
        diasUteis: 30,
        diasAtendimento: 30,
        cargaHorariaNominal: 380,
        nr17BoPct: 10.53,
        treinFbPct: 6.47,
        eficienciaOcupacao: 70.0,
        ajusteBo: 0,
        safetyBuffer: 0,
        volumePlanejado: 19912,
        mesReferencia: state.sizingCurrentMonth || '2026-11'
    };
    
    renderSizingView();
    showToast('Parâmetros restaurados para o padrão da planilha!', 'info');
}

// FLASH HIGHLIGHT ON RECALCULATED CELLS
function highlightCellUpdate(el) {
    if (!el) return;
    el.classList.remove('cell-recalculated-flash');
    void el.offsetWidth;
    el.classList.add('cell-recalculated-flash');
}

// RECALCULATE & UPDATE ALL SIZING RESULTS
let _sizingDebounceTimer = null;

function recalcSizing(fromInputs = true) {
    if (!state.sizingParams) state.sizingParams = {};
    const p = state.sizingParams;
    
    // Read from inputs if user edited form
    if (fromInputs) {
        const getNum = (id, fallback) => {
            const el = document.getElementById(id);
            if (!el) return fallback;
            let valStr = String(el.value || '').trim();
            if (!valStr) return fallback;
            // Suporte resiliente a formatos BR com ponto de milhar (ex: 1.000 ou 10.270)
            if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(valStr)) {
                valStr = valStr.replace(/\./g, '').replace(',', '.');
            } else if (valStr.includes(',')) {
                valStr = valStr.replace(',', '.');
            }
            const val = parseFloat(valStr);
            return isNaN(val) ? fallback : val;
        };
        
        const activeId = document.activeElement ? document.activeElement.id : '';

        // QUADRO 1: VOZ
        p.volumeMensalVoz = Math.max(0, getNum('input-sizing-vol-voz', p.volumeMensalVoz || 19912));
        if (activeId === 'input-sizing-vol-voz' || activeId === 'input-sizing-abandono-max') {
            const defAtendVoz = Math.round(p.volumeMensalVoz * (1.0 - ((parseFloat(p.abandonoMax) || 3.5) / 100.0)));
            const elAtendVoz = document.getElementById('input-sizing-vol-atendidas');
            if (elAtendVoz) elAtendVoz.value = defAtendVoz;
            p.volAtendidas = defAtendVoz;
        } else {
            p.volAtendidas = Math.max(0, getNum('input-sizing-vol-atendidas', p.volAtendidas !== undefined ? p.volAtendidas : 19215));
        }

        p.tmaVoz = Math.max(1, getNum('input-sizing-tma-voz', p.tmaVoz || 480));
        p.slaMeta = Math.min(100, Math.max(1, getNum('input-sizing-sla-meta', p.slaMeta || 80)));
        p.nsMinimo = Math.min(100, Math.max(1, getNum('input-sizing-ns-minimo', p.nsMinimo || 60)));
        p.tmeMax = Math.max(1, getNum('input-sizing-tme-max', p.tmeMax || 20));
        p.abandonoMax = Math.min(100, Math.max(0, getNum('input-sizing-abandono-max', p.abandonoMax || 3.5)));
        p.telasVoz = Math.max(1, getNum('input-sizing-telas-voz', p.telasVoz || 1.0));
        p.eficienciaTelaAdicionalVoz = Math.min(100, Math.max(1, getNum('input-sizing-eficiencia-tela-voz', (p.eficienciaTelaAdicionalVoz !== undefined && p.eficienciaTelaAdicionalVoz !== null) ? p.eficienciaTelaAdicionalVoz : 65.0)));
        p.dmmPercent = Math.min(100, Math.max(0.01, getNum('input-sizing-dmm', p.dmmPercent || 5.62)));
        p.hmmPercent = Math.min(100, Math.max(0.01, getNum('input-sizing-hmm', p.hmmPercent || 9.7)));
        p.shrinkageLanche = Math.min(99, Math.max(0, getNum('input-sizing-shrink-lanche', p.shrinkageLanche || 10.5)));
        p.shrinkageTreinamento = Math.min(99, Math.max(0, getNum('input-sizing-shrink-treino', p.shrinkageTreinamento || 4.0)));
        p.shrinkageFeedback = Math.min(99, Math.max(0, getNum('input-sizing-shrink-fb', p.shrinkageFeedback || 1.5)));
        p.shrinkageNR17 = Math.min(99, Math.max(0, getNum('input-sizing-shrink-nr17', p.shrinkageNR17 || 17.0)));
        p.ajusteVoz = getNum('input-sizing-ajuste-voz', p.ajusteVoz || 0);
        
        // QUADRO 2: CHAT
        p.volumeMensalChat = Math.max(0, getNum('input-sizing-vol-chat', (p.volumeMensalChat !== undefined && p.volumeMensalChat !== null) ? p.volumeMensalChat : 3000));
        if (activeId === 'input-sizing-vol-chat' || activeId === 'input-sizing-abandono-max-chat') {
            const defAtendChat = Math.round(p.volumeMensalChat * (1.0 - ((parseFloat(p.abandonoMaxChat) || 3.5) / 100.0)));
            const elAtendChat = document.getElementById('input-sizing-vol-atendidas-chat');
            if (elAtendChat) elAtendChat.value = defAtendChat;
            p.volAtendidasChat = defAtendChat;
        } else {
            p.volAtendidasChat = Math.max(0, getNum('input-sizing-vol-atendidas-chat', p.volAtendidasChat !== undefined ? p.volAtendidasChat : 2895));
        }

        p.tmaChat = Math.max(1, getNum('input-sizing-tma-chat', p.tmaChat || 480));
        p.slaMetaChat = Math.min(100, Math.max(1, getNum('input-sizing-sla-meta-chat', p.slaMetaChat || 80)));
        p.nsMinimoChat = Math.min(100, Math.max(1, getNum('input-sizing-ns-minimo-chat', p.nsMinimoChat || 60)));
        p.tmeMaxChat = Math.max(1, getNum('input-sizing-tme-max-chat', p.tmeMaxChat || 20));
        p.abandonoMaxChat = Math.min(100, Math.max(0, getNum('input-sizing-abandono-max-chat', p.abandonoMaxChat || 3.5)));
        p.telasChat = Math.max(1, getNum('input-sizing-telas-chat', (p.telasChat !== undefined && p.telasChat !== null) ? p.telasChat : (p.telasSimultaneas || 1.0)));
        p.telasSimultaneas = p.telasChat;
        p.eficienciaTelaAdicional = Math.min(100, Math.max(1, getNum('input-sizing-eficiencia-tela-chat', (p.eficienciaTelaAdicional !== undefined && p.eficienciaTelaAdicional !== null) ? p.eficienciaTelaAdicional : 65.0)));
        p.dmmPercentChat = Math.min(100, Math.max(0.01, getNum('input-sizing-dmm-chat', p.dmmPercentChat || 5.62)));
        p.hmmPercentChat = Math.min(100, Math.max(0.01, getNum('input-sizing-hmm-chat', p.hmmPercentChat || 9.7)));
        p.shrinkageLancheChat = Math.min(99, Math.max(0, getNum('input-sizing-shrink-lanche-chat', p.shrinkageLancheChat || 10.5)));
        p.shrinkageTreinamentoChat = Math.min(99, Math.max(0, getNum('input-sizing-shrink-treino-chat', p.shrinkageTreinamentoChat || 4.0)));
        p.shrinkageFeedbackChat = Math.min(99, Math.max(0, getNum('input-sizing-shrink-fb-chat', p.shrinkageFeedbackChat || 1.5)));
        p.shrinkageNR17Chat = Math.min(99, Math.max(0, getNum('input-sizing-shrink-nr17-chat', p.shrinkageNR17Chat || 17.0)));
        p.ajusteChat = getNum('input-sizing-ajuste-chat', p.ajusteChat || 0);
        
        // QUADRO 3: BKO
        p.volumeMensalBO = Math.max(0, getNum('input-sizing-vol-bo', (p.volumeMensalBO !== undefined && p.volumeMensalBO !== null) ? p.volumeMensalBO : 500));
        if (activeId === 'input-sizing-vol-bo') {
            const defAtendBO = p.volumeMensalBO;
            const elAtendBO = document.getElementById('input-sizing-vol-atendidas-bo');
            if (elAtendBO) elAtendBO.value = defAtendBO;
            p.volAtendidasBO = defAtendBO;
        } else {
            p.volAtendidasBO = Math.max(0, getNum('input-sizing-vol-atendidas-bo', p.volAtendidasBO !== undefined ? p.volAtendidasBO : 500));
        }

        p.diasUteis = Math.max(1, getNum('input-sizing-dias-uteis-bo', p.diasUteis || 30));
        p.ajusteBo = getNum('input-sizing-ajuste-bo', p.ajusteBo || 0);
        p.tmaBO = Math.max(1, getNum('input-sizing-tma-bo', p.tmaBO || 600));
        p.diasAtendimento = Math.max(1, getNum('input-sizing-dias-atend', p.diasAtendimento || 30));
        p.nr17BoPct = Math.min(99, Math.max(0, getNum('input-sizing-nr17-bo-pct', p.nr17BoPct || 10.53)));
        p.treinFbPct = Math.min(99, Math.max(0, getNum('input-sizing-trein-fb-pct', p.treinFbPct || 6.47)));
        p.eficienciaOcupacao = Math.min(100, Math.max(1, getNum('input-sizing-eficiencia', p.eficienciaOcupacao || 70.0)));
        
        p.aumentoPctChamadas = getNum('input-sizing-aumento-pct', p.aumentoPctChamadas || 0);
        p.volumePlanejado = Math.max(0, getNum('input-sizing-vol-planejado', p.volumePlanejado || 19912));
        p.safetyBuffer = Math.max(0, getNum('input-sizing-safety-buffer', p.safetyBuffer || 0));
        
        const elMes = document.getElementById('input-sizing-mes-ref');
        if (elMes && elMes.value) {
            p.mesReferencia = elMes.value;
            state.sizingCurrentMonth = elMes.value;
        }
    }
    
    // Execute calculations
    const resVoz = calcSizingN1Voz(p);
    const resChat = calcSizingN1Chat(p);
    const resBO = calcSizingN2Backoffice(p);
    
    // Update calculated results back in params object
    p.volAtendidas = resVoz.volAtendidas;
    p.volAtendidasChat = resChat.volAtendidas;
    p.volAtendidasBO = resBO.volAtendidas;
    
    const safetyBuffer = Math.max(0, parseInt(p.safetyBuffer) || 0);
    const totalPAs = resVoz.paContratada + resChat.paContratada + resBO.paContratada + safetyBuffer;
    
    const setInputVal = (id, val) => {
        const el = document.getElementById(id);
        if (el && val !== undefined && val !== null) {
            if (document.activeElement === el) return;
            const strVal = String(val);
            if (el.value !== strVal) {
                el.value = strVal;
                highlightCellUpdate(el);
            }
        }
    };
    
    const mesLabel = getMonthOnly(state.sizingCurrentMonth || p.mesReferencia || '2026-11');
    
    // Update calculated cells in Quadro 1 (Voz)
    setInputVal('input-sizing-mes-label-voz', mesLabel);
    setInputVal('input-sizing-vol-atendidas', resVoz.volAtendidas);
    setInputVal('input-sizing-vol-dmm', resVoz.volDMM);
    setInputVal('input-sizing-vol-hmm', resVoz.volHMM);
    setInputVal('input-sizing-erlang', resVoz.erlang);
    setInputVal('input-sizing-pas-voz', resVoz.pas);
    setInputVal('input-sizing-pa-contratada-voz', resVoz.paContratada);
    setInputVal('input-sizing-chamadas-op-voz', resVoz.chamadasOp);
    
    // Update calculated cells in Quadro 2 (Chat)
    setInputVal('input-sizing-mes-label-chat', mesLabel);
    setInputVal('input-sizing-vol-atendidas-chat', resChat.volAtendidas);
    setInputVal('input-sizing-vol-dmm-chat', resChat.volDMM);
    setInputVal('input-sizing-vol-hmm-chat', resChat.volHMM);
    setInputVal('input-sizing-erlang-chat', resChat.erlang);
    setInputVal('input-sizing-pas-chat', resChat.pas);
    setInputVal('input-sizing-pa-contratada-chat', resChat.paContratada);
    setInputVal('input-sizing-chamadas-op-chat', resChat.chamadasOp);
    
    // Update calculated cells in Quadro 3 (BKO)
    setInputVal('input-sizing-mes-label-bo', mesLabel);
    setInputVal('input-sizing-vol-atendidas-bo', p.volAtendidasBO !== undefined ? p.volAtendidasBO : resBO.volBase);
    setInputVal('input-sizing-vol-dia-bo', resBO.volDia);
    setInputVal('input-sizing-prod-max-dia', resBO.prodMaxDia);
    setInputVal('input-sizing-pas-bo', resBO.pas);
    setInputVal('input-sizing-pa-contratada-bo', resBO.paContratada);
    setInputVal('input-sizing-chamadas-op-bo', resBO.chamadasOp);
    setInputVal('input-sizing-tma-real-min', resBO.tmaRealMinFmt);
    setInputVal('input-sizing-ch-nominal-fmt', resBO.chNominalFmt);
    setInputVal('input-sizing-ch-trabalho', resBO.chTrabalhoFmt);
    setInputVal('input-sizing-horas-mes', resBO.horasMesFmt);
    setInputVal('input-sizing-horas-produtivas', resBO.horasProdutivasFmt);
    setInputVal('input-sizing-ch-efetivo', resBO.chEfetivoFmt);

    // Update individual desvio badges on quadros
    const updateDesvioBadge = (badgeId, valReal, valPlan) => {
        const elBadge = document.getElementById(badgeId);
        if (!elBadge) return;
        const diff = valReal - valPlan;
        const pct = valPlan > 0 ? (diff / valPlan) * 100 : 0;
        const sign = pct >= 0 ? '+' : '';
        elBadge.textContent = `${sign}${pct.toFixed(1)}%`;
        if (pct > 5.0) {
            elBadge.style.color = '#ef4444';
        } else if (pct < -5.0) {
            elBadge.style.color = '#3b82f6';
        } else {
            elBadge.style.color = '#10b981';
        }
    };
    updateDesvioBadge('sizing-desvio-badge-voz', resVoz.volAtendidas, resVoz.volBase);
    updateDesvioBadge('sizing-desvio-badge-chat', resChat.volAtendidas, resChat.volBase);
    updateDesvioBadge('sizing-desvio-badge-bo', p.volAtendidasBO !== undefined ? p.volAtendidasBO : resBO.volBase, resBO.volBase);
    
    // 1. Update KPI widgets
    const elPasVoz = document.getElementById('widget-sizing-pas-voz');
    const elSubVoz = document.getElementById('widget-sizing-sub-voz');
    if (elPasVoz) elPasVoz.textContent = resVoz.paContratada;
    if (elSubVoz) elSubVoz.textContent = `${resVoz.m} agentes (${resVoz.telasBrutas} ${resVoz.telasBrutas > 1 ? 'telas' : 'tela'} • ${resVoz.capacidadeRealTelas.toFixed(2).replace('.', ',')}x real • HMM: ${resVoz.volHMM})`;
    const elCapRealVozBadge = document.getElementById('badge-sizing-cap-real-voz');
    if (elCapRealVozBadge) elCapRealVozBadge.textContent = `(${resVoz.capacidadeRealTelas.toFixed(2).replace('.', ',')}x real)`;
    
    const elPasChat = document.getElementById('widget-sizing-pas-chat');
    const elSubChat = document.getElementById('widget-sizing-sub-chat');
    if (elPasChat) elPasChat.textContent = resChat.paContratada;
    if (elSubChat) elSubChat.textContent = `${resChat.m} agentes (${resChat.telasBrutas} telas • ${resChat.capacidadeRealTelas.toFixed(2).replace('.', ',')}x real)`;
    const elCapRealBadge = document.getElementById('badge-sizing-cap-real-chat');
    if (elCapRealBadge) elCapRealBadge.textContent = `(${resChat.capacidadeRealTelas.toFixed(2).replace('.', ',')}x real)`;
    
    const elPasBO = document.getElementById('widget-sizing-pas-bo');
    const elSubBO = document.getElementById('widget-sizing-sub-bo');
    if (elPasBO) elPasBO.textContent = resBO.paContratada;
    if (elSubBO) elSubBO.textContent = `${resBO.prodMaxDia} atend./dia por operador (${resBO.diasUteis}d úteis)`;
    
    const elTotalPas = document.getElementById('widget-sizing-total-pas');
    const elTotalSub = document.getElementById('widget-sizing-total-sub');
    if (elTotalPas) elTotalPas.textContent = totalPAs;
    if (elTotalSub) elTotalSub.textContent = `Voz: ${resVoz.paContratada} | Chat: ${resChat.paContratada} | BKO: ${resBO.paContratada}`;
    
    // 2. Update Safety buffer slider value display
    const elValBuffer = document.getElementById('sizing-val-safety-buffer');
    if (elValBuffer) elValBuffer.textContent = `+${safetyBuffer} PAs extras`;
    
    // 3. Update Aumento % Chamadas banner and live preview
    const aumentoPct = parseFloat(p.aumentoPctChamadas) || 0;
    const elBanner = document.getElementById('sizing-aumento-banner');
    if (elBanner) {
        if (aumentoPct !== 0) {
            elBanner.style.display = 'flex';
            elBanner.innerHTML = `
                <i class="fa-solid fa-arrow-trend-up" style="font-size: 1.25rem;"></i>
                <div>
                    <span><strong>Aumento de ${aumentoPct > 0 ? '+' : ''}${aumentoPct}% aplicado sobre os volumes base:</strong></span>
                    <div style="font-size: 0.8rem; margin-top: 0.2rem; opacity: 0.95;">
                        📞 Voz: ${resVoz.volBase.toLocaleString('pt-BR')} &rarr; <strong>${resVoz.volEfetivo.toLocaleString('pt-BR')}</strong> &bull;
                        📋 Backoffice: ${resBO.volBase.toLocaleString('pt-BR')} &rarr; <strong>${resBO.volEfetivo.toLocaleString('pt-BR')}</strong>
                    </div>
                </div>
            `;
        } else {
            elBanner.style.display = 'none';
        }
    }
    
    const elLivePrev = document.getElementById('sizing-aumento-live-preview');
    if (elLivePrev) {
        elLivePrev.innerHTML = `
            <strong>Volumes Efetivos Calculados (${aumentoPct > 0 ? '+' : ''}${aumentoPct}%):</strong><br>
            &bull; N1 Voz: <strong>${resVoz.volEfetivo.toLocaleString('pt-BR')}</strong> (base: ${resVoz.volBase.toLocaleString('pt-BR')})<br>
            &bull; N2 Backoffice: <strong>${resBO.volEfetivo.toLocaleString('pt-BR')}</strong> (base: ${resBO.volBase.toLocaleString('pt-BR')})
        `;
    }
    
    // 4. Update Contractual & Governance Alerts
    const alertsContainer = document.getElementById('sizing-alerts-container');
    if (alertsContainer) {
        alertsContainer.innerHTML = '';
        
        // Alert 1: Desvio Contratual (Threshold 5%) - Comparação entre Volume Atendidas (Realizado) e Volume Mês (Planejado)
        const volPlanVoz = resVoz.volBase;
        const volRealVoz = resVoz.volAtendidas;
        const diffVolVoz = volRealVoz - volPlanVoz;
        const diffPctVoz = volPlanVoz > 0 ? (diffVolVoz / volPlanVoz) * 100 : 0;

        const volPlanChat = resChat.volBase;
        const volRealChat = resChat.volAtendidas;
        const diffVolChat = volRealChat - volPlanChat;
        const diffPctChat = volPlanChat > 0 ? (diffVolChat / volPlanChat) * 100 : 0;

        const volPlanBO = resBO.volBase;
        const volRealBO = (resBO.volAtendidas !== undefined && resBO.volAtendidas !== null) ? resBO.volAtendidas : (p.volAtendidasBO !== undefined ? p.volAtendidasBO : resBO.volBase);
        const diffVolBO = volRealBO - volPlanBO;
        const diffPctBO = volPlanBO > 0 ? (diffVolBO / volPlanBO) * 100 : 0;

        const volPlanTotal = volPlanVoz + volPlanChat + volPlanBO;
        const volRealTotal = volRealVoz + volRealChat + volRealBO;
        const diffVolTotal = volRealTotal - volPlanTotal;
        const diffPctTotal = volPlanTotal > 0 ? (diffVolTotal / volPlanTotal) * 100 : 0;
        
        const mesRef = state.sizingCurrentMonth || p.mesReferencia || '2026-11';
        const confData = state.sizingConfirmedMonths && state.sizingConfirmedMonths[mesRef];
        let refFooterHtml = '';
        if (confData && confData.confirmedAt) {
            const d = new Date(confData.confirmedAt);
            const dStr = d.toLocaleDateString('pt-BR');
            const hStr = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            refFooterHtml = `
                <div class="sizing-alert-ref">
                    <i class="fa-solid fa-circle-check" style="color: var(--color-success); font-size: 0.85rem;"></i>
                    <span>Ref.: Projeção de <strong>${formatMonthName(mesRef)}</strong> confirmada em <strong>${dStr} às ${hStr}</strong>${confData.confirmedBy ? ` (${confData.confirmedBy})` : ''}</span>
                </div>
            `;
        } else {
            refFooterHtml = `
                <div class="sizing-alert-ref" style="opacity: 0.85;">
                    <i class="fa-solid fa-pen-to-square" style="color: var(--color-primary); font-size: 0.85rem;"></i>
                    <span>Ref.: Projeção de <strong>${formatMonthName(mesRef)}</strong> em edição (não confirmada)</span>
                </div>
            `;
        }

        const canalBreakdownHtml = `
            <div style="display: flex; flex-wrap: wrap; gap: 1rem; margin: 0.45rem 0; font-size: 0.82rem; background: rgba(0,0,0,0.15); padding: 0.4rem 0.75rem; border-radius: 6px;">
                <span>📞 <strong>Voz:</strong> ${volRealVoz.toLocaleString('pt-BR')} atendidas vs ${volPlanVoz.toLocaleString('pt-BR')} plan. (<strong>${diffPctVoz >= 0 ? '+' : ''}${diffPctVoz.toFixed(1)}%</strong>)</span>
                <span>💬 <strong>Chat:</strong> ${volRealChat.toLocaleString('pt-BR')} atendidas vs ${volPlanChat.toLocaleString('pt-BR')} plan. (<strong>${diffPctChat >= 0 ? '+' : ''}${diffPctChat.toFixed(1)}%</strong>)</span>
                <span>📋 <strong>Backoffice:</strong> ${volRealBO.toLocaleString('pt-BR')} atendidas vs ${volPlanBO.toLocaleString('pt-BR')} plan. (<strong>${diffPctBO >= 0 ? '+' : ''}${diffPctBO.toFixed(1)}%</strong>)</span>
            </div>
        `;
        
        let desvioCardHtml = '';
        if (diffPctTotal > 5.0) {
            desvioCardHtml = `
                <div class="sizing-alert-card sizing-alert-warning">
                    <div class="sizing-alert-icon"><i class="fa-solid fa-triangle-exclamation"></i></div>
                    <div class="sizing-alert-content" style="flex: 1;">
                        <h4>Alerta de Desvio Contratual Crítico (+${diffPctTotal.toFixed(1)}%)</h4>
                        <p>
                            O volume consolidado de <strong>${volRealTotal.toLocaleString('pt-BR')} chamadas/demandas atendidas</strong> excede o planejado de <strong>${volPlanTotal.toLocaleString('pt-BR')}</strong> em <strong>+${diffPctTotal.toFixed(1)}% (+${diffVolTotal.toLocaleString('pt-BR')} demandas)</strong>.
                            ${canalBreakdownHtml}
                            <span style="color: #fbbf24; font-weight: 600;">Ação recomendada:</span> Acionar plano de contingência e renegociar aditivo contratual com os parceiros.
                        </p>
                        ${refFooterHtml}
                    </div>
                </div>
            `;
        } else if (diffPctTotal < -5.0) {
            desvioCardHtml = `
                <div class="sizing-alert-card sizing-alert-info">
                    <div class="sizing-alert-icon"><i class="fa-solid fa-circle-info"></i></div>
                    <div class="sizing-alert-content" style="flex: 1;">
                        <h4>Volume Abaixo do Planejado (${diffPctTotal.toFixed(1)}%)</h4>
                        <p>
                            O volume consolidado de <strong>${volRealTotal.toLocaleString('pt-BR')} chamadas/demandas atendidas</strong> está <strong>${Math.abs(diffPctTotal).toFixed(1)}% abaixo</strong> do teto planejado (${volPlanTotal.toLocaleString('pt-BR')}).
                            ${canalBreakdownHtml}
                            Oportunidade para rebalanceamento ou remanejamento de capacidade ociosa.
                        </p>
                        ${refFooterHtml}
                    </div>
                </div>
            `;
        } else {
            desvioCardHtml = `
                <div class="sizing-alert-card sizing-alert-success">
                    <div class="sizing-alert-icon"><i class="fa-solid fa-circle-check"></i></div>
                    <div class="sizing-alert-content" style="flex: 1;">
                        <h4>Volume Dentro da Tolerância Contratual (&plusmn;5%)</h4>
                        <p>
                            O volume consolidado de <strong>${volRealTotal.toLocaleString('pt-BR')} chamadas/demandas atendidas</strong> apresenta desvio de <strong>${diffPctTotal >= 0 ? '+' : ''}${diffPctTotal.toFixed(1)}%</strong> em relação ao planejado (${volPlanTotal.toLocaleString('pt-BR')}), operando em conformidade com o SLA.
                            ${canalBreakdownHtml}
                        </p>
                        ${refFooterHtml}
                    </div>
                </div>
            `;
        }
        
        // Alert 2: Gestão de Recursos e Capacidade (Acréscimo, Decréscimo ou Manutenção a partir da 2ª projeção)
        let contrataCardHtml = '';
        if (mesRef && /^\d{4}-\d{2}$/.test(mesRef)) {
            const parts = mesRef.split('-');
            const year = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10);
            
            let m2Month = month - 2;
            let m2Year = year;
            if (m2Month <= 0) {
                m2Month += 12;
                m2Year -= 1;
            }
            const strMesRef = `${String(month).padStart(2, '0')}/${year}`;
            const strMesM2 = `${String(m2Month).padStart(2, '0')}/${m2Year}`;

            // Localiza meses anteriores para identificar se estamos na 1ª projeção (baseline) ou na 2ª em diante
            const pastMonths = Object.keys(state.sizingHistory || {})
                .filter(m => /^\d{4}-\d{2}$/.test(m) && m < mesRef)
                .sort();
            
            // Se for o mês inicial (2026-11) ou não houver histórico de mês anterior:
            if (pastMonths.length === 0 || mesRef === '2026-11') {
                contrataCardHtml = `
                    <div class="sizing-alert-card sizing-alert-info">
                        <div class="sizing-alert-icon"><i class="fa-solid fa-users-gear"></i></div>
                        <div class="sizing-alert-content" style="flex: 1;">
                            <h4>Capacidade Operacional Base (Quadro Atual Alocado)</h4>
                            <p>
                                O mês de <strong>${strMesRef}</strong> consolida a capacidade do time atualmente alocado na operação com <strong>${totalPAs} PAs contratadas</strong> (📞 Voz: ${resVoz.paContratada} | 💬 Chat: ${resChat.paContratada} | 📋 Backoffice: ${resBO.paContratada}).
                                Como a equipe já se encontra contratada e ativa para este baseline, <strong>não há necessidade de nova contratação</strong>.
                                A apuração de <strong>acréscimo ou decréscimo</strong> de recursos será considerada <strong>a partir da 2ª projeção</strong> em relação a esta base.
                            </p>
                            ${refFooterHtml}
                        </div>
                    </div>
                `;
            } else {
                // A partir da 2ª projeção: compara com o mês imediatamente anterior
                const prevMonthKey = pastMonths[pastMonths.length - 1];
                let prevParams = state.sizingHistory[prevMonthKey];
                let prevTotalPAs = totalPAs;
                let prevVozPAs = resVoz.paContratada;
                let prevChatPAs = resChat.paContratada;
                let prevBOPAs = resBO.paContratada;
                
                if (prevParams) {
                    const prevResVoz = calcSizingN1Voz(prevParams);
                    const prevResChat = calcSizingN1Chat(prevParams);
                    const prevResBO = calcSizingN2Backoffice(prevParams);
                    prevVozPAs = prevResVoz.paContratada;
                    prevChatPAs = prevResChat.paContratada;
                    prevBOPAs = prevResBO.paContratada;
                    prevTotalPAs = prevVozPAs + prevChatPAs + prevBOPAs + (parseInt(prevParams.safetyBuffer) || 0);
                }
                
                const diffPAs = totalPAs - prevTotalPAs;
                const diffVoz = resVoz.paContratada - prevVozPAs;
                const diffChat = resChat.paContratada - prevChatPAs;
                const diffBO = resBO.paContratada - prevBOPAs;
                const prevMonthLabel = formatMonthName(prevMonthKey);
                
                const breakdownVariacao = `
                    <div style="display: flex; flex-wrap: wrap; gap: 1rem; margin: 0.45rem 0; font-size: 0.82rem; background: rgba(0,0,0,0.15); padding: 0.4rem 0.75rem; border-radius: 6px;">
                        <span>📞 <strong>Voz:</strong> ${resVoz.paContratada} PAs (${diffVoz >= 0 ? '+' : ''}${diffVoz})</span>
                        <span>💬 <strong>Chat:</strong> ${resChat.paContratada} PAs (${diffChat >= 0 ? '+' : ''}${diffChat})</span>
                        <span>📋 <strong>Backoffice:</strong> ${resBO.paContratada} PAs (${diffBO >= 0 ? '+' : ''}${diffBO})</span>
                    </div>
                `;
                
                if (diffPAs > 0) {
                    // Acréscimo: Necessidade real de contratação
                    contrataCardHtml = `
                        <div class="sizing-alert-card sizing-alert-warning">
                            <div class="sizing-alert-icon"><i class="fa-solid fa-user-plus"></i></div>
                            <div class="sizing-alert-content" style="flex: 1;">
                                <h4>Necessidade de Acréscimo de Recursos (+${diffPAs} PAs)</h4>
                                <p>
                                    A projeção de <strong>${strMesRef}</strong> demanda <strong>${totalPAs} PAs</strong>, representando um acréscimo de <strong>+${diffPAs} PAs</strong> frente ao quadro contratado em ${prevMonthLabel} (${prevTotalPAs} PAs).
                                    ${breakdownVariacao}
                                    Para atender a essa ampliação de capacidade, o processo seletivo e treinamento de integração deve ocorrer com antecedência de <strong>45 dias (até ${strMesM2})</strong> para cumprimento da curva de aprendizado NR17.
                                </p>
                                ${refFooterHtml}
                            </div>
                        </div>
                    `;
                } else if (diffPAs < 0) {
                    // Decréscimo: Nenhuma contratação necessária, mitigação de ociosidade
                    contrataCardHtml = `
                        <div class="sizing-alert-card sizing-alert-info">
                            <div class="sizing-alert-icon"><i class="fa-solid fa-user-minus"></i></div>
                            <div class="sizing-alert-content" style="flex: 1;">
                                <h4>Decréscimo de Recursos / Ociosidade (-${Math.abs(diffPAs)} PAs)</h4>
                                <p>
                                    A projeção de <strong>${strMesRef}</strong> demanda <strong>${totalPAs} PAs</strong>, indicando uma redução de <strong>${Math.abs(diffPAs)} PAs</strong> em relação ao mês anterior (${prevMonthLabel}: ${prevTotalPAs} PAs).
                                    ${breakdownVariacao}
                                    <strong>Nenhuma contratação é necessária.</strong> Recomenda-se remanejamento de capacidade, realocação interna entre operações ou adequação de escalas para mitigar ociosidade de pessoal.
                                </p>
                                ${refFooterHtml}
                            </div>
                        </div>
                    `;
                } else {
                    // Quadro estável: Nenhuma alteração
                    contrataCardHtml = `
                        <div class="sizing-alert-card sizing-alert-success">
                            <div class="sizing-alert-icon"><i class="fa-solid fa-circle-check"></i></div>
                            <div class="sizing-alert-content" style="flex: 1;">
                                <h4>Quadro de Recursos Estável (${totalPAs} PAs)</h4>
                                <p>
                                    A projeção de <strong>${strMesRef}</strong> mantém exatamente as <strong>${totalPAs} PAs contratadas</strong> em operação no mês anterior (${prevMonthLabel}).
                                    ${breakdownVariacao}
                                    <strong>Nenhuma contratação ou desmobilização é necessária</strong>, operando com total equilíbrio de capacidade operacional.
                                </p>
                                ${refFooterHtml}
                            </div>
                        </div>
                    `;
                }
            }
        }
        
        alertsContainer.innerHTML = desvioCardHtml + contrataCardHtml;
    }
    
    // 5. Update Technical Detail Accordions
    const elDetailVoz = document.getElementById('sizing-calc-detail-voz');
    if (elDetailVoz) {
        elDetailVoz.innerHTML = `
            <div class="sizing-methodology-summary" style="margin-bottom: 1.25rem; padding: 0.9rem 1.2rem; background: rgba(235, 92, 39, 0.08); border-left: 4px solid var(--color-primary); border-radius: 6px; font-size: 0.83rem; color: var(--text-secondary); line-height: 1.6;">
                <strong style="color: var(--color-primary); display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.4rem; font-size: 0.9rem;">
                    <i class="fa-solid fa-calculator"></i> Memória Descritiva: Metodologia de Cálculo de Voz (Erlang C & NR 17)
                </strong>
                <span>A formulação de dimensionamento do canal <strong>Voz</strong> reproduz rigorosamente as regras da planilha de Engenharia de WFM:</span>
                <ul style="margin: 0.4rem 0 0.2rem 1.2rem; padding: 0;">
                    <li><strong>1. Demanda Efetiva e Atendidas:</strong> O Volume Mês base (${resVoz.volBase.toLocaleString('pt-BR')}) é multiplicado pela retenção esperada <code>(1 - Abandono)</code>, resultando em <strong>${resVoz.volAtendidas.toLocaleString('pt-BR')} chamadas atendidas</strong>.</li>
                    <li><strong>2. Concentração de Picos (DMM & HMM):</strong> Aplica-se a concentração no Dia de Maior Movimento (<code>DMM = ${p.dmmPercent}%</code>) obtendo <strong>${resVoz.volDMM.toLocaleString('pt-BR')} chamadas/dia</strong> e a concentração na Hora de Maior Movimento (<code>HMM = ${p.hmmPercent}%</code>) apurando <strong>${resVoz.volHMM.toLocaleString('pt-BR')} chamadas/hora de pico</strong>.</li>
                    <li><strong>3. Tráfego em Erlangs:</strong> A taxa de chegada de pico &lambda; = ${resVoz.lambda.toFixed(4)} cham/s multiplicada pelo TMA (${p.tmaVoz}s) gera a intensidade de tráfego de <strong>${resVoz.A.toFixed(2)} Erlangs</strong> (Erlang = ${resVoz.erlang}).</li>
                    <li><strong>4. Modelo Erlang C:</strong> O algoritmo calcula a probabilidade de espera em fila Pw e encontra <strong>${resVoz.m} operadores logados teóricos</strong> necessários para entregar Nível de Serviço &ge; ${p.slaMeta}% com espera &le; ${p.tmeMax}s (SL real apurado: <strong>${resVoz.achievedSL.toFixed(2)}%</strong>).</li>
                    <li><strong>5. Disponibilidade Regulamentar (NR 17) e Telas:</strong> Divide os agentes teóricos pelas telas simultâneas (${resVoz.telas.toFixed(1)}) e pela disponibilidade efetiva da NR 17 (<code>1 - 17% = 83%</code>), arredondando para cima: <code>&lceil; (m / Telas) / 0,83 &rceil;</code> = <strong>${resVoz.pas} PA's Necessárias</strong>.</li>
                    <li><strong>6. PA Contratada e Chamadas/Operador:</strong> Soma o ajuste manual (${resVoz.ajuste}) fixando <strong>${resVoz.paContratada} PA CONTRATADA</strong> e calcula a produtividade diária por operador: <code>(Vol_Atendidas / (PA_Contratada &times; 2 turnos)) / 21 dias úteis</code> = <strong>${resVoz.chamadasOp} chamadas/operador</strong>.</li>
                </ul>
            </div>
            <table class="sizing-calc-table">
                <tr><td class="calc-label">Volume Mês (Direcionador Principal)</td><td class="calc-formula">B17 (Vol_Base)</td><td class="calc-val">${resVoz.volBase.toLocaleString('pt-BR')} chamadas</td></tr>
                <tr><td class="calc-label">Taxa de Abandono Máxima</td><td class="calc-formula">B9 (Abandono_Max)</td><td class="calc-val">${p.abandonoMax}%</td></tr>
                <tr><td class="calc-label">Volume Atendidas</td><td class="calc-formula">B18 (=B17 * (1 - B9))</td><td class="calc-val">${resVoz.volAtendidas.toLocaleString('pt-BR')} chamadas</td></tr>
                <tr><td class="calc-label">DMM (MÉDIA 5)</td><td class="calc-formula">B19 (Concentração Dia Pico)</td><td class="calc-val">${p.dmmPercent}%</td></tr>
                <tr><td class="calc-label">Volume DMM</td><td class="calc-formula">B20 (=B17 * B$19)</td><td class="calc-val">${resVoz.volDMM.toLocaleString('pt-BR')} chamadas</td></tr>
                <tr><td class="calc-label">% HMM (Hora Maior Movimento)</td><td class="calc-formula">B12 (Concentração Hora Pico)</td><td class="calc-val">${p.hmmPercent}%</td></tr>
                <tr><td class="calc-label">Volume HMM</td><td class="calc-formula">B21 (=B20 * B$12)</td><td class="calc-val">${resVoz.volHMM.toLocaleString('pt-BR')} chamadas/hora</td></tr>
                <tr><td class="calc-label">TMA Mês (Tempo Médio Atendimento)</td><td class="calc-formula">B11 (TMA em segundos)</td><td class="calc-val">${p.tmaVoz}s</td></tr>
                <tr><td class="calc-label">Taxa de Chegada (&lambda;)</td><td class="calc-formula">B21 / 3600s</td><td class="calc-val">${resVoz.lambda.toFixed(4)} cham/s</td></tr>
                <tr><td class="calc-label">Erlang (Intensidade de Tráfego)</td><td class="calc-formula">B22 (=B21 * B$11 / 3600)</td><td class="calc-val">${resVoz.erlang} (${resVoz.A.toFixed(2)} Erlangs)</td></tr>
                <tr><td class="calc-label">Agentes Teóricos Logados (m)</td><td class="calc-formula">Agents(B22; B6; B8; B11)</td><td class="calc-val" style="color: var(--color-primary); font-weight: 700;">${resVoz.m} operadores</td></tr>
                <tr><td class="calc-label">Nível de Serviço Atingido (SL)</td><td class="calc-formula">1 - Pw * e^(-(m-A)*TME/TMA)</td><td class="calc-val">${resVoz.achievedSL.toFixed(2)}% (Meta: &ge; ${p.slaMeta}%)</td></tr>
                <tr><td class="calc-label">Telas Simultâneas</td><td class="calc-formula">B10</td><td class="calc-val">${resVoz.telas.toFixed(1)}</td></tr>
                <tr><td class="calc-label">Disponibilidade Efetiva NR 17</td><td class="calc-formula">1 - B16 (1 - 17%)</td><td class="calc-val">${resVoz.dispEfetiva.toFixed(1)}% (Total ref: ${resVoz.totalShrinkPct.toFixed(1)}%)</td></tr>
                <tr style="background: rgba(245, 158, 11, 0.08);"><td class="calc-label" style="font-weight: 700; color: #f59e0b;">PA's Necessárias</td><td class="calc-formula" style="color: #f59e0b;">B23 (=ARREDONDAR.PARA.CIMA((m / B10)/(1-B16); 0))</td><td class="calc-val" style="color: #f59e0b; font-size: 1.1rem; font-weight: 800;">${resVoz.pas} PAs</td></tr>
                <tr><td class="calc-label">Ajuste Manual</td><td class="calc-formula">B24 (Ajuste de contingência)</td><td class="calc-val">${resVoz.ajuste} PAs</td></tr>
                <tr style="background: rgba(235, 92, 39, 0.12);"><td class="calc-label" style="font-weight: 700; color: var(--text-main, var(--text-primary));">PA CONTRATADA (Voz)</td><td class="calc-formula" style="color: var(--text-main, var(--text-primary));">B25 (=B23 + B24)</td><td class="calc-val" style="color: var(--color-primary); font-size: 1.18rem; font-weight: 800;">${resVoz.paContratada} PAs</td></tr>
                <tr><td class="calc-label">CHAMADAS / OPERADOR</td><td class="calc-formula">B26 (=(B17*(1-B9)/(B25*2))/21)</td><td class="calc-val" style="color: var(--color-primary); font-weight: 700;">${resVoz.chamadasOp} chamadas/op</td></tr>
            </table>
        `;
    }

    const elDetailChat = document.getElementById('sizing-calc-detail-chat');
    if (elDetailChat) {
        elDetailChat.innerHTML = `
            <div class="sizing-methodology-summary" style="margin-bottom: 1.25rem; padding: 0.9rem 1.2rem; background: rgba(229, 95, 145, 0.08); border-left: 4px solid var(--color-secondary); border-radius: 6px; font-size: 0.83rem; color: var(--text-secondary); line-height: 1.6;">
                <strong style="color: var(--color-secondary); display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.4rem; font-size: 0.9rem;">
                    <i class="fa-solid fa-calculator"></i> Memória Descritiva: Metodologia de Cálculo de Chat (Erlang C & NR 17)
                </strong>
                <span>A formulação de dimensionamento do canal <strong>Chat</strong> segue rigorosamente a mesma lógica matemática do canal Voz, aplicando a concorrência de telas e premissas contratuais:</span>
                <ul style="margin: 0.4rem 0 0.2rem 1.2rem; padding: 0;">
                    <li><strong>1. Demanda Efetiva e Atendidas:</strong> O Volume Mês base (${resChat.volBase.toLocaleString('pt-BR')}) é multiplicado pela retenção esperada <code>(1 - Abandono)</code>, resultando em <strong>${resChat.volAtendidas.toLocaleString('pt-BR')} atendimentos realizados</strong>.</li>
                    <li><strong>2. Concentração de Picos (DMM & HMM):</strong> Aplica-se a concentração no Dia de Maior Movimento (<code>DMM = ${p.dmmPercentChat}%</code>) apurando <strong>${resChat.volDMM.toLocaleString('pt-BR')} conversas/dia</strong> e Hora de Maior Movimento (<code>HMM = ${p.hmmPercentChat}%</code>) apurando <strong>${resChat.volHMM.toLocaleString('pt-BR')} conversas/hora de pico</strong>.</li>
                    <li><strong>3. Tráfego em Erlangs:</strong> A taxa de chegada de pico &lambda; = ${resChat.lambda.toFixed(4)} conv/s multiplicada pelo TMA (${p.tmaChat}s) gera a intensidade de tráfego de <strong>${resChat.A.toFixed(2)} Erlangs</strong> (Erlang = ${resChat.erlang}).</li>
                    <li><strong>4. Modelo Erlang C:</strong> Apura <strong>${resChat.m} operadores logados teóricos</strong> necessários para garantir Nível de Serviço &ge; ${p.slaMetaChat}% com espera &le; ${p.tmeMaxChat}s (SL real: <strong>${resChat.achievedSL.toFixed(2)}%</strong>).</li>
                    <li><strong>5. Disponibilidade Regulamentar (NR 17) e Telas:</strong> Divide os agentes teóricos pelas telas simultâneas (${resChat.telas.toFixed(1)}) e pela disponibilidade efetiva da NR 17 (<code>1 - 17% = 83%</code>), arredondando para cima: <code>&lceil; (m / Telas) / 0,83 &rceil;</code> = <strong>${resChat.pas} PA's Necessárias</strong>.</li>
                    <li><strong>6. PA Contratada e Chamadas/Operador:</strong> Soma o ajuste manual (${resChat.ajuste}) resultando em <strong>${resChat.paContratada} PA CONTRATADA</strong> e apura a produtividade por operador: <code>(Vol_Atendidas / (PA_Contratada &times; 2 turnos)) / 21 dias úteis</code> = <strong>${resChat.chamadasOp} chamadas/operador</strong>.</li>
                </ul>
            </div>
            <table class="sizing-calc-table">
                <tr><td class="calc-label">Volume Mês (Direcionador Principal)</td><td class="calc-formula">C17 (Vol_Base)</td><td class="calc-val">${resChat.volBase.toLocaleString('pt-BR')} conversas</td></tr>
                <tr><td class="calc-label">Taxa de Abandono Máxima</td><td class="calc-formula">C9 (Abandono_Max)</td><td class="calc-val">${p.abandonoMaxChat}%</td></tr>
                <tr><td class="calc-label">Volume Atendidas</td><td class="calc-formula">C18 (=C17 * (1 - C9))</td><td class="calc-val">${resChat.volAtendidas.toLocaleString('pt-BR')} conversas</td></tr>
                <tr><td class="calc-label">DMM (MÉDIA 5)</td><td class="calc-formula">C19 (Concentração Dia Pico)</td><td class="calc-val">${p.dmmPercentChat}%</td></tr>
                <tr><td class="calc-label">Volume DMM</td><td class="calc-formula">C20 (=C17 * C$19)</td><td class="calc-val">${resChat.volDMM.toLocaleString('pt-BR')} conversas</td></tr>
                <tr><td class="calc-label">% HMM (Hora Maior Movimento)</td><td class="calc-formula">C12 (Concentração Hora Pico)</td><td class="calc-val">${p.hmmPercentChat}%</td></tr>
                <tr><td class="calc-label">Volume HMM</td><td class="calc-formula">C21 (=C20 * C$12)</td><td class="calc-val">${resChat.volHMM.toLocaleString('pt-BR')} conversas/hora</td></tr>
                <tr><td class="calc-label">TMA Mês (Tempo Médio Atendimento)</td><td class="calc-formula">C11 (TMA em segundos)</td><td class="calc-val">${p.tmaChat}s</td></tr>
                <tr><td class="calc-label">Taxa de Chegada (&lambda;)</td><td class="calc-formula">C21 / 3600s</td><td class="calc-val">${resChat.lambda.toFixed(4)} conv/s</td></tr>
                <tr><td class="calc-label">Erlang (Intensidade de Tráfego)</td><td class="calc-formula">C22 (=C21 * C$11 / 3600)</td><td class="calc-val">${resChat.erlang} (${resChat.A.toFixed(2)} Erlangs)</td></tr>
                <tr><td class="calc-label">Agentes Teóricos Logados (m)</td><td class="calc-formula">Agents(C22; C6; C8; C11)</td><td class="calc-val" style="color: var(--color-secondary); font-weight: 700;">${resChat.m} operadores</td></tr>
                <tr><td class="calc-label">Nível de Serviço Atingido (SL)</td><td class="calc-formula">1 - Pw * e^(-(m-A)*TME/TMA)</td><td class="calc-val">${resChat.achievedSL.toFixed(2)}% (Meta: &ge; ${p.slaMetaChat}%)</td></tr>
                <tr><td class="calc-label">Telas Simultâneas</td><td class="calc-formula">C10</td><td class="calc-val">${resChat.telas.toFixed(1)}</td></tr>
                <tr><td class="calc-label">Disponibilidade Efetiva NR 17</td><td class="calc-formula">1 - C16 (1 - 17%)</td><td class="calc-val">${resChat.dispEfetiva.toFixed(1)}% (Total ref: ${resChat.totalShrinkPct.toFixed(1)}%)</td></tr>
                <tr style="background: rgba(245, 158, 11, 0.08);"><td class="calc-label" style="font-weight: 700; color: #f59e0b;">PA's Necessárias</td><td class="calc-formula" style="color: #f59e0b;">C23 (=ARREDONDAR.PARA.CIMA((Agents/Telas)/(1-C16); 0))</td><td class="calc-val" style="color: #f59e0b; font-size: 1.1rem; font-weight: 800;">${resChat.pas} PAs</td></tr>
                <tr><td class="calc-label">Ajuste Manual</td><td class="calc-formula">C24 (Ajuste de contingência)</td><td class="calc-val">${resChat.ajuste} PAs</td></tr>
                <tr style="background: rgba(229, 95, 145, 0.12);"><td class="calc-label" style="font-weight: 700; color: var(--text-main, var(--text-primary));">PA CONTRATADA (Chat)</td><td class="calc-formula" style="color: var(--text-main, var(--text-primary));">C25 (=C23 + C24)</td><td class="calc-val" style="color: var(--color-secondary); font-size: 1.18rem; font-weight: 800;">${resChat.paContratada} PAs</td></tr>
                <tr><td class="calc-label">CHAMADAS / OPERADOR</td><td class="calc-formula">C26 (=(C17*(1-C9)/(C25*2))/21)</td><td class="calc-val" style="color: var(--color-secondary); font-weight: 700;">${resChat.chamadasOp} chamadas/op</td></tr>
            </table>
        `;
    }
    
    const elDetailBO = document.getElementById('sizing-calc-detail-bo');
    if (elDetailBO) {
        elDetailBO.innerHTML = `
            <div class="sizing-methodology-summary" style="margin-bottom: 1.25rem; padding: 0.9rem 1.2rem; background: rgba(16, 185, 129, 0.08); border-left: 4px solid var(--color-success); border-radius: 6px; font-size: 0.83rem; color: var(--text-secondary); line-height: 1.6;">
                <strong style="color: var(--color-success); display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.4rem; font-size: 0.9rem;">
                    <i class="fa-solid fa-calculator"></i> Memória Descritiva: Metodologia de Cálculo de Backoffice (Capacidade Linear)
                </strong>
                <span>O dimensionamento de <strong>Backoffice</strong> utiliza a metodologia de produtividade efetiva por jornada de trabalho da planilha oficial:</span>
                <ul style="margin: 0.4rem 0 0.2rem 1.2rem; padding: 0;">
                    <li><strong>1. Volume Diário:</strong> O Volume Mês (${resBO.volEfetivo}) dividido pelos Dias Úteis (${resBO.diasUteis}) resulta em <strong>${resBO.volDia} demandas/dia</strong> (<code>E6 / E7</code>).</li>
                    <li><strong>2. Deduções de Jornada (NR 17, Treinamento, Eficiência):</strong> Da jornada nominal de 380 min (${resBO.chNominalFmt}), deduzem-se 10,53% de pausas NR 17 (${resBO.chTrabalhoFmt} líquidos), treinamentos/feedback (6,47%) e aplica-se 70% de eficiência de ocupação, resultando em <strong>${resBO.chEfetivoFmt} de tempo efetivo de trabalho por operador/dia</strong>.</li>
                    <li><strong>3. Produtividade Máxima Diária:</strong> Carga horária efetiva dividida pelo TMA Real (00:10:00) resulta em <strong>${resBO.prodMaxDia} demandas/dia por operador</strong> (<code>E24 / E14</code>).</li>
                    <li><strong>4. PA's Necessárias:</strong> Demanda diária dividida pela produtividade máxima e por 2 turnos de atendimento, arredondando para cima: <code>&lceil; (Vol_Dia / Prod_Max) / 2 &rceil;</code> = <strong>${resBO.pas} PA's Necessárias</strong> (<code>E10</code>).</li>
                    <li><strong>5. PA Contratada e Demandas/Operador:</strong> Soma o ajuste (${resBO.ajuste}) gerando <strong>${resBO.paContratada} PA CONTRATADA</strong> (<code>E12</code>) e apura as demandas por operador: <code>E8 / (E12 &times; 2)</code> = <strong>${resBO.chamadasOp} chamadas/operador</strong> (<code>E13</code>).</li>
                </ul>
            </div>
            <table class="sizing-calc-table">
                <tr><td class="calc-label">Volume Mensal Backoffice Efetivo</td><td class="calc-formula">Vol_Base &times; (1 + ${aumentoPct}%)</td><td class="calc-val">${resBO.volEfetivo.toLocaleString('pt-BR')} demandas</td></tr>
                <tr><td class="calc-label">Dias Úteis no Mês</td><td class="calc-formula">Dias_Uteis</td><td class="calc-val">${resBO.diasUteis} dias</td></tr>
                <tr><td class="calc-label">Volume Diário a Produzir</td><td class="calc-formula">E6 / E7 (Vol_Efetivo / Dias_Uteis)</td><td class="calc-val">${resBO.volDia} demandas/dia</td></tr>
                <tr><td class="calc-label">Carga Horária Nominal</td><td class="calc-formula">Jornada Contratual</td><td class="calc-val">${resBO.chNominalMin} min (${resBO.chNominalFmt})</td></tr>
                <tr><td class="calc-label">NR 17 (Pausas Regulamentares)</td><td class="calc-formula">${resBO.nr17Pct}% da jornada</td><td class="calc-val">${resBO.chTrabalhoFmt} líquidos</td></tr>
                <tr><td class="calc-label">Horas Mês</td><td class="calc-formula">CH Trabalho &times; ${resBO.diasAtend} dias</td><td class="calc-val">${resBO.horasMesFmt}</td></tr>
                <tr><td class="calc-label">Treinamento + Feedback</td><td class="calc-formula">${resBO.treinFbPct}% da jornada líq.</td><td class="calc-val">${resBO.horasProdutivasFmt} produtivas</td></tr>
                <tr><td class="calc-label">% deste tempo falando (padrão de mercado)</td><td class="calc-formula">Eficiência (${resBO.eficienciaPct.toFixed(1)}%)</td><td class="calc-val">${resBO.chEfetivoFmt} efetivo</td></tr>
                <tr><td class="calc-label">TMA Real em Minutos</td><td class="calc-formula">TMA_Seg / 60</td><td class="calc-val">${resBO.tmaRealMinFmt}</td></tr>
                <tr><td class="calc-label">Prod. Máx. Operador/Dia</td><td class="calc-formula">E24 / E14 (CH_Efetiva / TMA_Real)</td><td class="calc-val" style="color: var(--color-success); font-weight: 700;">${resBO.prodMaxDia} demandas/dia</td></tr>
                <tr><td class="calc-label">PA's Necessárias</td><td class="calc-formula">&lceil; (Vol_Dia / Prod_Max) / 2 &rceil;</td><td class="calc-val" style="color: var(--color-success); font-size: 1.05rem; font-weight: 700;">${resBO.pas} PAs</td></tr>
                <tr><td class="calc-label">Ajuste Manual</td><td class="calc-formula">Ajuste</td><td class="calc-val">${resBO.ajuste} PAs</td></tr>
                <tr style="background: rgba(16, 185, 129, 0.08);"><td class="calc-label" style="font-weight: 700; color: var(--text-main, var(--text-primary));">PA CONTRATADA (BKO)</td><td class="calc-formula" style="color: var(--text-main, var(--text-primary));">E10 + E11 (PA's Necessárias + Ajuste)</td><td class="calc-val" style="color: var(--color-success); font-size: 1.15rem; font-weight: 700;">${resBO.paContratada} PAs</td></tr>
                <tr><td class="calc-label">CHAMADAS / OPERADOR</td><td class="calc-formula">E8 / (E12 &times; 2)</td><td class="calc-val" style="color: var(--color-success); font-weight: 700;">${resBO.chamadasOp} chamadas/op</td></tr>
            </table>
        `;
    }
    
    // Save to persistent storage
    saveCurrentSizingMonthSnapshot();
}

// RENDER SIZING VIEW (INITIAL POPULATION & EVENT HOOKING)
function renderSizingView() {
    if (!state.sizingParams) {
        state.sizingParams = {
            aumentoPctChamadas: 0,
            volumeMensalVoz: 19912,
            volAtendidas: 19215,
            tmaVoz: 480,
            slaMeta: 80,
            nsMinimo: 60,
            tmeMax: 20,
            abandonoMax: 3.5,
            dmmPercent: 5.62,
            hmmPercent: 9.7,
            shrinkageLanche: 10.5,
            shrinkageTreinamento: 4.0,
            shrinkageFeedback: 1.5,
            shrinkageNR17: 17.0,
            telasSimultaneas: 1.0,
            ajusteVoz: 0,
            volumeMensalChat: 3000,
            volAtendidasChat: 2895,
            tmaChat: 480,
            volumeMensalBO: 500,
            volAtendidasBO: 500,
            tmaBO: 600,
            diasUteis: 30,
            diasAtendimento: 30,
            cargaHorariaNominal: 380,
            nr17BoPct: 10.53,
            treinFbPct: 6.47,
            eficienciaOcupacao: 70.0,
            ajusteBo: 0,
            safetyBuffer: 0,
            volumePlanejado: 19912,
            mesReferencia: '2026-11'
        };
    }
    if (!state.sizingHistory) state.sizingHistory = {};
    if (!state.sizingCurrentMonth || state.sizingCurrentMonth < '2026-11') {
        state.sizingCurrentMonth = '2026-11';
    }
    
    const curMonth = state.sizingCurrentMonth || '2026-11';
    
    // Coleta apenas meses a partir de Nov/2026 (sem histórico anterior a isso)
    const monthSet = new Set(Object.keys(state.sizingHistory || {}).filter(m => m >= '2026-11'));
    monthSet.add(curMonth);
    monthSet.add('2026-11');
    
    const sortedMonths = Array.from(monthSet).filter(m => /^\d{4}-\d{2}$/.test(m)).sort();
    const latestMonth = sortedMonths[sortedMonths.length - 1];
    const isLatestMonth = (curMonth === latestMonth);
    const isConfirmed = !!(state.sizingConfirmedMonths && state.sizingConfirmedMonths[curMonth]);
    const isTemporarilyUnlocked = !!(state.sizingUnlockedMonths && state.sizingUnlockedMonths[curMonth]);
    const isLocked = (!isLatestMonth || isConfirmed) && !isTemporarilyUnlocked;
    
    // 1. Render Month Selector & Status
    const elSelect = document.getElementById('sizing-mes-select');
    if (elSelect) {
        elSelect.innerHTML = sortedMonths.map(m => {
            const isConf = !!(state.sizingConfirmedMonths && state.sizingConfirmedMonths[m]);
            const isLatest = (m === latestMonth);
            const isUnl = !!(state.sizingUnlockedMonths && state.sizingUnlockedMonths[m]);
            let icon = '🔒 ';
            let statusTag = 'Histórico';
            if (isUnl) {
                icon = 'âš ï¸ ';
                statusTag = 'Reaberto';
            } else if (isConf) {
                icon = '✅ ';
                statusTag = 'Confirmado';
            } else if (isLatest) {
                icon = '📅 ';
                statusTag = 'Vigente';
            }
            const selected = (m === curMonth) ? 'selected' : '';
            return `<option value="${m}" ${selected}>${icon}${formatMonthName(m)} (${statusTag})</option>`;
        }).join('');
    }
    
    // 2. Render Lock Status Badge
    const elLockBadge = document.getElementById('sizing-lock-badge');
    if (elLockBadge) {
        if (isTemporarilyUnlocked) {
            elLockBadge.className = 'sizing-lock-badge badge-reopened';
            elLockBadge.innerHTML = '<i class="fa-solid fa-lock-open"></i> Reaberto para Ajustes (Histórico)';
        } else if (isConfirmed) {
            elLockBadge.className = 'sizing-lock-badge badge-confirmed';
            elLockBadge.innerHTML = '<i class="fa-solid fa-circle-check"></i> Projeção Confirmada (Somente Leitura)';
        } else if (isLocked) {
            elLockBadge.className = 'sizing-lock-badge badge-locked';
            elLockBadge.innerHTML = '<i class="fa-solid fa-lock"></i> Somente Visualização (Histórico)';
        } else {
            elLockBadge.className = 'sizing-lock-badge badge-open';
            elLockBadge.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Aberto para edição (Vigente)';
        }
    }
    
    // 3. Render Action Buttons
    const btnConfirmMonth = document.getElementById('btn-sizing-confirm-month');
    if (btnConfirmMonth) {
        if (isLatestMonth && !isConfirmed && !isTemporarilyUnlocked) {
            btnConfirmMonth.style.display = 'inline-flex';
        } else {
            btnConfirmMonth.style.display = 'none';
        }
    }

    const btnDiscard = document.getElementById('btn-sizing-discard-month');
    if (btnDiscard) {
        if (isLatestMonth && curMonth > '2026-11' && !isConfirmed) {
            btnDiscard.style.display = 'inline-flex';
        } else {
            btnDiscard.style.display = 'none';
        }
    }
    
    // 4. Render History Banner and Action Buttons
    const elHistoryBanner = document.getElementById('sizing-history-banner');
    const elHistoryText = document.getElementById('sizing-history-banner-text');
    const btnUnlock = document.getElementById('btn-sizing-unlock-history');
    const btnRelock = document.getElementById('btn-sizing-relock-history');
    
    if (elHistoryBanner) {
        if (isLocked || !isLatestMonth || isConfirmed) {
            elHistoryBanner.style.display = 'flex';
            if (isTemporarilyUnlocked) {
                if (elHistoryText) {
                    elHistoryText.innerHTML = `⚠️ Projeção de <strong>${formatMonthName(curMonth)}</strong> <strong>reaberta para edição</strong>. As alterações salvas atualizarão este período.`;
                }
                if (btnUnlock) btnUnlock.style.display = 'none';
                if (btnRelock) btnRelock.style.display = 'inline-flex';
            } else if (isConfirmed) {
                const confInfo = state.sizingConfirmedMonths[curMonth];
                const dataFmt = confInfo?.confirmedAt ? new Date(confInfo.confirmedAt).toLocaleString('pt-BR') : '';
                if (elHistoryText) {
                    elHistoryText.innerHTML = `✅ Projeção de <strong>${formatMonthName(curMonth)}</strong> <strong>confirmada e fechada</strong>${dataFmt ? ` em ${dataFmt}` : ''} (Somente Leitura).`;
                }
                if (btnUnlock) btnUnlock.style.display = 'inline-flex';
                if (btnRelock) btnRelock.style.display = 'none';
            } else {
                if (elHistoryText) {
                    elHistoryText.innerHTML = `Visualizando projeção histórica de <strong>${formatMonthName(curMonth)}</strong> (Somente Leitura).`;
                }
                if (btnUnlock) btnUnlock.style.display = 'inline-flex';
                if (btnRelock) btnRelock.style.display = 'none';
            }
        } else {
            elHistoryBanner.style.display = 'none';
        }
    }
    
    // 4. Fill form inputs from parameters
    const p = state.sizingParams;
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el && val !== undefined && val !== null) el.value = val;
    };
    
    // QUADRO 1: VOZ
    setVal('input-sizing-vol-voz', p.volumeMensalVoz);
    setVal('input-sizing-vol-atendidas', p.volAtendidas);
    setVal('input-sizing-tma-voz', p.tmaVoz);
    setVal('input-sizing-sla-meta', p.slaMeta);
    setVal('input-sizing-ns-minimo', p.nsMinimo);
    setVal('input-sizing-tme-max', p.tmeMax);
    setVal('input-sizing-abandono-max', p.abandonoMax);
    setVal('input-sizing-telas-voz', p.telasVoz !== undefined ? p.telasVoz : 1.0);
    setVal('input-sizing-eficiencia-tela-voz', p.eficienciaTelaAdicionalVoz !== undefined ? p.eficienciaTelaAdicionalVoz : 65);
    setVal('input-sizing-dmm', p.dmmPercent);
    setVal('input-sizing-hmm', p.hmmPercent);
    setVal('input-sizing-shrink-lanche', p.shrinkageLanche);
    setVal('input-sizing-shrink-treino', p.shrinkageTreinamento);
    setVal('input-sizing-shrink-fb', p.shrinkageFeedback);
    setVal('input-sizing-shrink-nr17', p.shrinkageNR17);
    setVal('input-sizing-ajuste-voz', p.ajusteVoz);
    
    // QUADRO 2: CHAT
    setVal('input-sizing-vol-chat', p.volumeMensalChat);
    setVal('input-sizing-vol-atendidas-chat', p.volAtendidasChat);
    setVal('input-sizing-tma-chat', p.tmaChat);
    setVal('input-sizing-sla-meta-chat', p.slaMetaChat);
    setVal('input-sizing-ns-minimo-chat', p.nsMinimoChat);
    setVal('input-sizing-tme-max-chat', p.tmeMaxChat);
    setVal('input-sizing-abandono-max-chat', p.abandonoMaxChat);
    setVal('input-sizing-telas-chat', p.telasSimultaneas);
    setVal('input-sizing-eficiencia-tela-chat', p.eficienciaTelaAdicional !== undefined ? p.eficienciaTelaAdicional : 65);
    setVal('input-sizing-dmm-chat', p.dmmPercentChat);
    setVal('input-sizing-hmm-chat', p.hmmPercentChat);
    setVal('input-sizing-shrink-lanche-chat', p.shrinkageLancheChat);
    setVal('input-sizing-shrink-treino-chat', p.shrinkageTreinamentoChat);
    setVal('input-sizing-shrink-fb-chat', p.shrinkageFeedbackChat);
    setVal('input-sizing-shrink-nr17-chat', p.shrinkageNR17Chat);
    setVal('input-sizing-ajuste-chat', p.ajusteChat);
    
    // QUADRO 3: BKO
    setVal('input-sizing-vol-bo', p.volumeMensalBO);
    setVal('input-sizing-vol-atendidas-bo', p.volAtendidasBO !== undefined ? p.volAtendidasBO : p.volumeMensalBO);
    setVal('input-sizing-dias-uteis-bo', p.diasUteis);
    setVal('input-sizing-tma-bo', p.tmaBO);
    setVal('input-sizing-dias-atend', p.diasAtendimento);
    setVal('input-sizing-nr17-bo-pct', p.nr17BoPct);
    setVal('input-sizing-trein-fb-pct', p.treinFbPct);
    setVal('input-sizing-eficiencia', p.eficienciaOcupacao);
    setVal('input-sizing-ajuste-bo', p.ajusteBo);
    
    setVal('input-sizing-aumento-pct', p.aumentoPctChamadas);
    setVal('input-sizing-vol-planejado', p.volumePlanejado);
    setVal('input-sizing-safety-buffer', p.safetyBuffer);
    setVal('input-sizing-mes-ref', curMonth);
    
    // 5. Apply Lock State: disable all sheet inputs if month is locked
    const sheetInputs = document.querySelectorAll('.sizing-sheet-table input');
    sheetInputs.forEach(inp => {
        inp.disabled = isLocked;
    });
    const btnReset = document.getElementById('btn-sizing-reset-defaults');
    if (btnReset) btnReset.disabled = isLocked;
    const btnImport = document.getElementById('btn-sizing-import-excel');
    if (btnImport) btnImport.disabled = isLocked;
    
    // Setup event listeners if not already bound
    setupSizingEventListeners();
    
    // Calculate and render all outputs
    recalcSizing(false);
}

// SETUP EVENT LISTENERS FOR SIZING INPUTS & ACTIONS
let _sizingListenersBound = false;

function setupSizingEventListeners() {
    if (_sizingListenersBound) return;
    _sizingListenersBound = true;
    
    // Recalculate on any input, change, keyup, paste or blur event
    const container = document.getElementById('view-sizing');
    if (container) {
        container.querySelectorAll('input:not([readonly])').forEach(input => {
            const triggerRecalc = () => {
                if (_sizingDebounceTimer) clearTimeout(_sizingDebounceTimer);
                _sizingDebounceTimer = setTimeout(() => {
                    recalcSizing(true);
                }, 50);
            };
            input.addEventListener('input', triggerRecalc);
            input.addEventListener('change', triggerRecalc);
            input.addEventListener('keyup', triggerRecalc);
            input.addEventListener('paste', () => setTimeout(() => recalcSizing(true), 10));
            input.addEventListener('blur', () => recalcSizing(true));
        });
    }
    
    // Buttons
    const btnImport = document.getElementById('btn-sizing-import-excel');
    const fileInput = document.getElementById('sizing-file-input');
    if (btnImport && fileInput) {
        btnImport.addEventListener('click', () => {
            fileInput.value = '';
            fileInput.click();
        });
        fileInput.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                importSizingVolumes(e.target.files[0]);
            }
        });
    }
    
    const btnRecalc = document.getElementById('btn-sizing-recalc');
    if (btnRecalc) {
        btnRecalc.addEventListener('click', () => {
            recalcSizing(true);
            showToast('Dimensionamento recalculado com sucesso!', 'success', 2500);
        });
    }
    
    const btnReset = document.getElementById('btn-sizing-reset-defaults');
    if (btnReset) {
        btnReset.addEventListener('click', resetSizingDefaults);
    }
}

// EXCEL / CSV IMPORTER FOR SIZING VOLUMES
function importSizingVolumes(file) {
    if (!verificarPermissao('OPERADOR')) {
        alert('Acesso negado: Perfil OPERADOR ou ADMIN necessário.');
        return;
    }
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
                showToast('Erro: Nenhuma planilha encontrada no arquivo.', 'error');
                return;
            }
            
            const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
            if (!rows || rows.length < 2) {
                showToast('Erro: A planilha deve conter cabeçalho e pelo menos uma linha de dados.', 'error');
                return;
            }
            
            let headerRowIdx = 0;
            const normalize = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
            
            for (let r = 0; r < Math.min(6, rows.length); r++) {
                const rCols = (rows[r] || []).map(normalize);
                if (rCols.some(c => c.includes('voz') || c.includes('chat') || c.includes('backoffice') || c.includes('bko') || c.includes('volume') || c.includes('demanda'))) {
                    headerRowIdx = r;
                    break;
                }
            }
            
            const headers = (rows[headerRowIdx] || []).map(normalize);
            const dataRow = rows[headerRowIdx + 1] || [];
            
            let updatedCount = 0;
            const summary = [];
            
            headers.forEach((h, idx) => {
                const val = dataRow[idx];
                if (val === undefined || val === null || val === '') return;
                const numVal = parseFloat(val);
                
                if (h.includes('voz') || (h.includes('volume') && h.includes('voz')) || h.includes('voice') || h.includes('telefone')) {
                    if (!isNaN(numVal) && numVal >= 0) {
                        state.sizingParams.volumeMensalVoz = Math.round(numVal);
                        updatedCount++;
                        summary.push(`Voz: ${Math.round(numVal).toLocaleString('pt-BR')}`);
                    }
                } else if (h.includes('backoffice') || h.includes('bko') || h.includes('bo') || h.includes('retaguarda') || h.includes('offline')) {
                    if (!isNaN(numVal) && numVal >= 0) {
                        state.sizingParams.volumeMensalBO = Math.round(numVal);
                        updatedCount++;
                        summary.push(`BKO: ${Math.round(numVal).toLocaleString('pt-BR')}`);
                    }
                } else if (h.includes('dias') || h.includes('uteis') || h.includes('dias uteis')) {
                    if (!isNaN(numVal) && numVal > 0 && numVal <= 31) {
                        state.sizingParams.diasUteis = Math.round(numVal);
                        updatedCount++;
                        summary.push(`Dias Úteis: ${Math.round(numVal)}`);
                    }
                } else if (h.includes('planej') || h.includes('meta') || h.includes('contrat')) {
                    if (!isNaN(numVal) && numVal >= 0) {
                        state.sizingParams.volumePlanejado = Math.round(numVal);
                        updatedCount++;
                        summary.push(`Planejado: ${Math.round(numVal).toLocaleString('pt-BR')}`);
                    }
                } else if (h.includes('aument') || h.includes('cresc') || h.includes('variac') || h.includes('delta')) {
                    if (!isNaN(numVal)) {
                        state.sizingParams.aumentoPctChamadas = numVal;
                        updatedCount++;
                        summary.push(`Aumento %: ${numVal}%`);
                    }
                } else if (h.includes('mes') || h.includes('periodo') || h.includes('referencia')) {
                    const strVal = String(val).trim();
                    if (/^\d{4}-\d{2}$/.test(strVal)) {
                        state.sizingParams.mesReferencia = strVal;
                        state.sizingCurrentMonth = strVal;
                        updatedCount++;
                        summary.push(`Mês: ${strVal}`);
                    }
                }
            });
            
            if (updatedCount > 0) {
                renderSizingView();
                showToast(`✅ ${updatedCount} parâmetros importados da planilha! (${summary.join(', ')})`, 'success', 6000);
            } else {
                showToast('Aviso: Nenhuma coluna correspondente identificada na planilha.', 'warning', 8000);
            }
        } catch (err) {
            console.error('[Import Sizing Error]', err);
            showToast('Erro ao processar planilha: ' + err.message, 'error');
        }
    };
    reader.readAsArrayBuffer(file);
}

// ==========================================================================
// MÓDULO: DIAGNÓSTICO DO CLIENTE (ATENDIMENTO)
// Volumetria (M-2, M-1, M), Efetividade SLA (7 dias) e Importação Excel
// ==========================================================================

const SEED_DEPARA_IA = {"0":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"APOIO_CANCELAMENTO_COMPRA":{"produto":"Aproxima Aê","motivo":"Cancelamento e Reembolso","submotivo":"Solicitação"},"APOIO_CARTAO_CREDITO_USO":{"produto":"Mandala","motivo":"Limite","submotivo":"Orientações Gerais"},"APOIO_CARTOES_TIPOS":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Tipos de Cartão"},"APOIO_CONSULTA_PEDIDOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Consulta de Pedidos"},"APOIO_DESBLOQUEIO":{"produto":"Aproxima Aê","motivo":"Bloqueio / Desbloqueio","submotivo":"-"},"APOIO_ERRO_LINK_PAGTO":{"produto":"Link de Pagamento","motivo":"Erro","submotivo":"Não Consegue Gerar Link"},"APOIO_PERDAO_DE_DIVIDAS":{"produto":"Cobrança","motivo":"Acordo de Dívidas","submotivo":"-"},"APOIO_PROCON":{"produto":"Atendimento","motivo":"Canal Crítico","submotivo":"PROCON"},"APOIO_TIPO_BOLETO":{"produto":"Cobrança","motivo":"Tipos de Boleto","submotivo":"-"},"APP_AGENDA_PAY":{"produto":"Conta","motivo":"Agenda Pay","submotivo":"Orientações Gerais"},"APP_AGENDA_PGTO_PAY":{"produto":"Conta","motivo":"Agenda Pay","submotivo":"Orientações Gerais"},"APP_CADASTRO_FINALIZADO":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"-"},"APP_CALCULADORA_LUCRO":{"produto":"Educação Financeira","motivo":"Calculadora de Lucro","submotivo":"-"},"APP_CANCELAR_AGENDAMENTO":{"produto":"Conta","motivo":"Agenda Pay","submotivo":"Orientações Gerais"},"APP_CARTAO_FISICO":{"produto":"Cartão Físico","motivo":"Orientações Gerais","submotivo":"-"},"APP_CARTAO_VIRTUAL_PRE_PAGO":{"produto":"Cartão Virtual","motivo":"Orientações Gerais","submotivo":"-"},"APP_COMPROVANTE_ERRO":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Comprovante"},"APP_DADOS_CONTA":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Dados da Conta"},"APP_DOWNLOAD":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"APP_EDUC_FINAN_DEFINICAO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"APP_EMANA_PAY_+":{"produto":"Conta","motivo":"Emana Pay +","submotivo":"Orientações Gerais"},"APP_EMANA_PAY_+_MISSOES":{"produto":"Conta","motivo":"Emana Pay +","submotivo":"Orientações Gerais"},"APP_EMANA_PAY_+_RECOMPENSA":{"produto":"Conta","motivo":"Emana Pay +","submotivo":"Orientações Gerais"},"APP_ERRO_ACESSO_RESET":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Erro Alteração Senha"},"APP_ERRO_DESBLOQUEIO_CARTAO":{"produto":"Mandala","motivo":"Erro","submotivo":"-"},"APP_ERRO_ENVIO_DOC.":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"APP_ERRO_FALHA_SELFIE":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"APP_ERRO_LINK_PAGAMENTO":{"produto":"Link de Pagamento","motivo":"Erro","submotivo":"-"},"APP_ERRO_NAVEGACAO":{"produto":"Aplicativo","motivo":"Erro","submotivo":"-"},"APP_ERRO_TRANSACOES":{"produto":"Aplicativo","motivo":"Erro","submotivo":"-"},"APP_ERRO_TRAVADO":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"APP_EXTRATO":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Detalhamento de Extrato"},"APP_FUNCIONALIDADES_DESBLOQUEIO":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"APP_HOME":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"APP_LOGIN_EXCEDIDO":{"produto":"Aplicativo","motivo":"Login","submotivo":"Tentativas Diárias Excedidas"},"APP_MEUS_SONHOS_DEFINICAO":{"produto":"Conta","motivo":"Meus Sonhos","submotivo":"Orientações Gerais"},"APP_MEUS_SONHOS_OBJETIVO":{"produto":"Conta","motivo":"Meus Sonhos","submotivo":"Orientações Gerais"},"APP_ONBOARDING":{"produto":"Conta","motivo":"Onboarding","submotivo":"Orientações Gerais"},"APP_ONBOARDING_ERRO":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"APP_PAGAMENTO_CONTA":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"APP_PAGAR_CONTAS":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"APP_PAGAR_CONTAS_":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"APP_PAISES_FUNCIONAMENTO":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"APP_PERFIL":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"-"},"APP_RECARGA_CELULAR":{"produto":"Aplicativo","motivo":"Recarga de Celular / SPTrans / Vale-Compras","submotivo":"Orientações Gerais"},"APP_SENHA":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Orientação sobre alteração"},"APP_TRANSFERIR":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"APP_USO_CAMERA":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"APP_VALIDACAO_DISPOSITIVO":{"produto":"Aplicativo","motivo":"Validação de dispositivo","submotivo":"-"},"APP_VERSAO_ATUAL":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"APROXIMA_AE_CANCELAR_VENDA":{"produto":"Aproxima Aê","motivo":"Cancelamento e Reembolso","submotivo":"Solicitação"},"APROXIMA_AE_COMO_UTILIZAR":{"produto":"Aproxima Aê","motivo":"Usabilidade","submotivo":"Orientações Gerais"},"APROXIMA_AE_DEFINICAO":{"produto":"Aproxima Aê","motivo":"Aquisição e Condições","submotivo":"-"},"APROXIMA_AE_DESATIVAR":{"produto":"Aproxima Aê","motivo":"Desativar Funcionalidade","submotivo":"-"},"APROXIMA_AE_DESBLOQUEIO":{"produto":"Aproxima Aê","motivo":"Bloqueio / Desbloqueio","submotivo":"-"},"APROXIMA_AE_DESENVOLVEDOR":{"produto":"Aproxima Aê","motivo":"Orientações Gerais","submotivo":"Modo Desenvolvedor"},"APROXIMA_AE_ELEGIBILIDADE":{"produto":"Aproxima Aê","motivo":"Elegibilidade","submotivo":"-"},"APROXIMA_AE_ERRO_ATIVACAO":{"produto":"Aproxima Aê","motivo":"Erro","submotivo":"Não Especificado"},"APROXIMA_AE_ERRO_INESPERADO":{"produto":"Aproxima Aê","motivo":"Erro","submotivo":"Não Especificado"},"APROXIMA_AE_EXTENSÃO":{"produto":"Aproxima Aê","motivo":"Orientações Gerais","submotivo":"Orientações Extensão"},"APROXIMA_AE_NFC":{"produto":"Aproxima Aê","motivo":"Orientações Gerais","submotivo":"NFC"},"APROXIMA_AE_PREMISSAS":{"produto":"Aproxima Aê","motivo":"Elegibilidade","submotivo":"-"},"APROXIMA_AE_SEGURANCA":{"produto":"Aproxima Aê","motivo":"Orientações Gerais","submotivo":"Segurança"},"APROXIMA_AE_TAXAS":{"produto":"Aproxima Aê","motivo":"Aquisição e Condições","submotivo":"-"},"APROXIMA_AE_TRANSACOES_NEGADAS":{"produto":"Aproxima Aê","motivo":"Transação","submotivo":"Negada"},"APROXIMA_AE_TROCA_APARELHO":{"produto":"Aproxima Aê","motivo":"Orientações Gerais","submotivo":"Troca de Aparelho"},"APROXIMA_AE_VANTAGENS":{"produto":"Aproxima Aê","motivo":"Aquisição e Condições","submotivo":"-"},"APROXIMA_AE_VENDAS":{"produto":"Aproxima Aê","motivo":"Extrato","submotivo":"Histórico de Vendas"},"APROXIMAE_AE_NFC":{"produto":"Aproxima Aê","motivo":"Orientações Gerais","submotivo":"NFC"},"BLOQUEIO-CONTA":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Conta Bloqueada"},"CADASTRO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"CADASTRO_ALTERACAO_VIA_APP":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Atualização Via App"},"CADASTRO_DADOS_CAD":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"CADASTRO_DADOS_CADAST":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"CADASTRO_EMAIL":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"CADASTRO_ENDERECO":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"CADASTRO_MULTIPLOS_DADOS":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"CADASTRO_NOME_SOBRENOME":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"CADASTRO_TELEFONE":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"CAMPANHA_CONSULTORA_APROXIMA_AE":{"produto":"Aproxima Aê","motivo":"Campanhas","submotivo":"-"},"CAMPANHA_LIVE_12_DO_12":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"CAMPANHA_MAES_2026_TXS_REDUZIDAS":{"produto":"Aproxima Aê","motivo":"Campanhas","submotivo":"-"},"CAMPANHA_NATAL_CARTÃO_CREDITO_MANDALA":{"produto":"Mandala","motivo":"Campanhas","submotivo":"Natal"},"CAMPANHA_PRIMEIRA_RECOMPENSA":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"CAMPANHA_SEGURO_2025":{"produto":"Seguros","motivo":"Campanhas","submotivo":"-"},"CANCELAMENTO_COMPRA":{"produto":"Aproxima Aê","motivo":"Cancelamento e Reembolso","submotivo":"Solicitação"},"CANCELAR_CONTA":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"CARTAO_BLOQUEIO":{"produto":"Cartão Físico","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio / Desbloqueio pelo App"},"CARTAO_BLOQUEIO_SENHA":{"produto":"Cartão Físico","motivo":"Bloqueio / Desbloqueio","submotivo":"Senha Incorreta"},"CARTAO_COMPRA NEGADA":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"CARTAO_COMPRA_NEGADA":{"produto":"Conta","motivo":"Transação","submotivo":"Negada"},"CARTAO_CRED_COD_BARRAS":{"produto":"Mandala","motivo":"Fatura","submotivo":"Solicitação de Codigo de Barras"},"CARTAO_CREDITO_ACORDO":{"produto":"Mandala","motivo":"Acordo","submotivo":"-"},"CARTAO_CREDITO_ANTECIPACAO":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Antecipado"},"CARTAO_CREDITO_ANTECIPACAO_PARC":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Antecipado"},"CARTAO_CREDITO_ATIVACAO":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"CARTAO_CREDITO_CANCELAMENTO_CARTÃO":{"produto":"Mandala","motivo":"Cancelamento","submotivo":"Solicitação"},"CARTAO_CREDITO_DADOS":{"produto":"Mandala","motivo":"Dados do Cartão","submotivo":"-"},"CARTAO_CREDITO_DDA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Aberto em DDA"},"CARTAO_CREDITO_DEFINICAO":{"produto":"Mandala","motivo":"Aquisição e Condições","submotivo":"-"},"CARTAO_CREDITO_DESBLOQUEIO":{"produto":"Mandala","motivo":"Bloqueio / Desbloqueio","submotivo":"Desbloqueio"},"CARTAO_CREDITO_DESCON_COMPRA":{"produto":"Mandala","motivo":"Transação","submotivo":"Contestação de Valores"},"CARTAO_CREDITO_ERRO":{"produto":"Mandala","motivo":"Menu Minhas Faturas","submotivo":"Erro"},"CARTAO_CREDITO_ESPACO_BELEM":{"produto":"Mandala","motivo":"Espaço Belém","submotivo":"-"},"CARTAO_CREDITO_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"CARTAO_CREDITO_HABILITAR":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"CARTAO_CREDITO_JUROS_APOS":{"produto":"Mandala","motivo":"Taxas / Tarifas / Juros / Impostos","submotivo":"-"},"CARTAO_CREDITO_LIMITE":{"produto":"Mandala","motivo":"Limite","submotivo":"Limite Insuficiente/Solic Aumento"},"CARTAO_CREDITO_MENU":{"produto":"Mandala","motivo":"Menu Minhas Faturas","submotivo":"-"},"CARTAO_CREDITO_NOVA_EXPERIENCIA":{"produto":"Mandala","motivo":"Orientações Gerais","submotivo":""},"CARTAO_CREDITO_OPCOES_PAGAMENTO":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"CARTAO_CREDITO_PUSH_APP":{"produto":"Mandala","motivo":"Notificações","submotivo":"-"},"CARTAO_CREDITO_ROTATIVO":{"produto":"Mandala","motivo":"Orientações Gerais","submotivo":"Rotativo"},"CARTAO_CREDITO_TARIFAS":{"produto":"Mandala","motivo":"Taxas / Tarifas / Juros / Impostos","submotivo":"-"},"CARTAO_CREDITO_UTILIZACAO":{"produto":"Mandala","motivo":"Usabilidade","submotivo":"-"},"CARTAO_CREDITO_VENCIMENTO":{"produto":"Mandala","motivo":"Fatura","submotivo":"-"},"CARTAO_DE_CREDITO":{"produto":"Mandala","motivo":"Uso exclusivo no Capta","submotivo":"-"},"CARTAO_DEFINICAO":{"produto":"Mandala","motivo":"Aquisição e Condições","submotivo":"-"},"CARTAO_DESBLOQUEIO":{"produto":"Mandala","motivo":"Bloqueio / Desbloqueio","submotivo":"Desbloqueio"},"CARTAO_FISICO_ENTREGUE":{"produto":"Mandala","motivo":"Cartão Físico","submotivo":"-"},"CARTAO_NOME_IMPRESSO":{"produto":"Mandala","motivo":"Dados do Cartão","submotivo":"-"},"CARTAO_PARCELAMENTO_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Parcelamento de Fatura"},"CARTAO_RASTREIO":{"produto":"Cartão Físico","motivo":"Emissão do Cartão","submotivo":"Status Envio"},"CARTAO_SOLICITACAO":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"CARTAO_VIRTUAL_ERRO":{"produto":"Mandala","motivo":"Cartão Virtual","submotivo":"Erro"},"CARTOES":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Tipos de Cartão"},"COBRANÇA_PROB_ASSESSORIAS":{"produto":"Cobrança","motivo":"Problema com Assessoria de Cobrança","submotivo":"-"},"COMPRA-NEGADA":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"CONSULT_FAQ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"CONSULTAR-BOLETO":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"CONSULTAR-DETALHES-FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"CONSULTAR-FATURAS":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"CONTA_ABERTURA":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Abertura de Conta"},"CONTA_AGENDAMENTO_PAGAMENTO":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Agendamento de Pagamento"},"CONTA_BALCAO_RECEBIVEIS":{"produto":"Conta","motivo":"Balcão de Recebíveis","submotivo":"-"},"CONTA_BLOQEIO_SPD":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Conta Bloqueada"},"CONTA_COMPROVANTE":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Comprovantes"},"CONTA_COMPROVANTE_ENCERRAMENTO":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Orientações Gerais"},"CONTA_DADOS_NAO_RECONHECIDOS":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Desconhecimento da Conta"},"CONTA_DESCONHECIMENTO_CONTA":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Desconhecimento da Conta"},"CONTA_DETALHAMENTO_EXTRATO":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Detalhamento de Extrato"},"CONTA_ENCERRAMENTO":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"CONTA_ENCERRAMENTO_FALECIMENTO":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"CONTA_FGC":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"-"},"CONTA_FUNCIONALIDADES_VENDAS":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"-"},"CONTA_IMPOSTO_RENDA":{"produto":"Conta","motivo":"Informe de Rendimentos","submotivo":"Solicitação"},"CONTA_INFORME_RENDIMENTOS":{"produto":"Conta","motivo":"Informe de Rendimentos","submotivo":"Orientações Gerais"},"CONTA_INFORME_RENDIMENTOS_DESATIVADA":{"produto":"Conta","motivo":"Informe de Rendimentos","submotivo":"-"},"CONTA_PAGAMENTO":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"CONTA_REATIVACAO":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Reativação"},"CONTA_RECEBIMENTO_VENDAS":{"produto":"Conta","motivo":"Conta Remunerada","submotivo":"Orientações Gerais"},"CONTA_REMUN_RENDIMENTOS":{"produto":"Conta","motivo":"Conta Remunerada","submotivo":"Orientações Gerais"},"CONTA_REMUNERADA_CANCELAMENTO":{"produto":"Conta","motivo":"Conta Remunerada","submotivo":"Orientações Gerais"},"CONTA_TRANSACOES_DESCONHECIDA":{"produto":"Conta","motivo":"Transação","submotivo":"Contestação de Valores"},"CONTA_TRANSACOES_GOLPE":{"produto":"Conta","motivo":"Transação","submotivo":"Golpe"},"CONTA_VANTAGENS":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Vantagens da Conta"},"CREDITO_AUMENTO_LIMITE":{"produto":"Mandala","motivo":"Limite","submotivo":"Aumento Limite"},"CREDITO_COD_BARRAS":{"produto":"Mandala","motivo":"Fatura","submotivo":"Solicitação de Codigo de Barras"},"CREDITO_CONSULTA_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"CREDITO_DETALHES_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"CREDITO_FECHAMENTO_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"CREDITO_PARCELAMENTO_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Parcelamento de Fatura"},"CREDITO_SOLICITACAO":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"CREDITO_ULTIMAS_TRANSACOES":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"DESBLOQUEIO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"DIFICULDADE_LINK_PAGAMENTO":{"produto":"Link de Pagamento","motivo":"Instabilidade / Indisponibilidade","submotivo":"-"},"ENCERRAR":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"ESPACO DIGITAL":{"produto":"Subadquirência","motivo":"Comissão RN/Minha Loja","submotivo":"Orientações Gerais"},"ESTOQUE_CASA_ALTERAÇÕES_APOLICE":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"-"},"ESTOQUE_CASA_ASSIS_EMERGENCIAL":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"-"},"ESTOQUE_CASA_COBERTURAS":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Orientações Gerais"},"ESTOQUE_CASA_DEFINIÇÃO":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Orientações Gerais"},"ESTOQUE_CASA_ESTORNO":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Estorno"},"ESTOQUE_CASA_KIT_BOAS_VINDAS":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"-"},"ESTOQUE_CASA_PAGAMENTO":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Orientações Gerais"},"ESTOQUE_CASA_SINISTRO":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Orientações Gerais"},"ESTOQUE_CASA_VIGENCIA":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Orientações Gerais"},"FAQ_QUESTIONS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"FATURA_PROTEGIDA_CANCELAR":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Cancelamento"},"FATURA_PROTEGIDA_CONTRATAR":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Contratação"},"FATURA_PROTEGIDA_DEFINIÇÃO":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"FATURA_PROTEGIDA_DUPLICIDADE":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"FATURA_PROTEGIDA_INDENIZACAO":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"FATURA_PROTEGIDA_PROB_PGTO":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Problema Pagamento"},"FATURA_PROTEGIDA_SORTEIO":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"GREET_USER":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_BOAS_VINDAS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_ENCERRAMENTO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_NAO_ENCONTRADO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_NPS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TRANSBORDO_CHAT":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TRANSBORDO_URA_CARTAO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TRANSBORDO_URA_CONTA":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TRANSBORDO_URA_COSM":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TRANSBORDO_URA_COSM.":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IMPOSTO DE RENDA":{"produto":"Conta","motivo":"Informe de Rendimentos","submotivo":"Solicitação"},"LIMITE-CARTAO":{"produto":"Mandala","motivo":"Limite","submotivo":"Orientações Gerais"},"LINK_BIOMETRIA":{"produto":"Link de Pagamento","motivo":"Biometria","submotivo":"-"},"MELHOR-DIA-COMPRA":{"produto":"Mandala","motivo":"Orientações Gerais","submotivo":"Melhor Dia de Compra"},"no_faq":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"NOT_FOUND":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"NPS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"PAG_EMANA_PAY":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEDIDOS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"PEP_ACORDO":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Consulta de Pedidos"},"PEP_ADESAO":{"produto":"Pag Emana Pay (PEP)","motivo":"Aquisição e Condições","submotivo":"-"},"PEP_ANTECIPAÇÃO_DEFINIÇÃO":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEP_ANTECIPACAO_PARCELA_COM_JUROS":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"},"PEP_ATUALIZACAO_EMAIL_TELEFONE":{"produto":"Pag Emana Pay (PEP)","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"PEP_BENEFICIOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEP_BOLETO_CONSULTAR":{"produto":"Pag Emana Pay (PEP)","motivo":"Boleto","submotivo":"Orientações Gerais"},"PEP_BOLETO_INDEVIDO":{"produto":"Pag Emana Pay (PEP)","motivo":"Boleto","submotivo":"Cobrança Indevida"},"PEP_BOLETOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEP_CANAIS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEP_COMPENSAÇÃO_RECOMPOSIÇÃO_LIMITE":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Prazo de Compensação"},"PEP_CONSULTAR_LIMITE_CREDITO":{"produto":"Pag Emana Pay (PEP)","motivo":"Limite","submotivo":"Orientações Gerais"},"PEP_DESCONTO_IOF":{"produto":"Pag Emana Pay (PEP)","motivo":"Taxas / Tarifas / Juros / Impostos","submotivo":"-"},"PEP_ENCARGOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Taxas / Tarifas / Juros / Impostos","submotivo":"-"},"PEP_FORMAS_PAGAMENTO":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Orientações Gerais"},"PEP_GESTÃO_PEDIDOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Consulta de Pedidos"},"PEP_INADIMPLENCIA":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEP_INFORME_RENDIMENTOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Informe de Rendimentos","submotivo":"-"},"PEP_JORNADA_ANTECIPAÇÃO_PPP":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"},"PEP_PAGAMENTO_PEDIDO":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Orientações Gerais"},"PEP_PEDIDO_IMPERSONADO":{"produto":"Pag Emana Pay (PEP)","motivo":"Pedido Impersonado","submotivo":"-"},"PEP_PROB_ANTECIPAÇÃO_PPP":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Erro Pagamento Antecipado"},"PEP_TOKEN":{"produto":"Pag Emana Pay (PEP)","motivo":"Token","submotivo":"-"},"PEP_TOKEN_PROBLEMAS":{"produto":"Pag Emana Pay (PEP)","motivo":"Token","submotivo":"Erro com Token"},"PEP_VALIDACAO_TOKEN":{"produto":"Pag Emana Pay (PEP)","motivo":"Token","submotivo":"-"},"PEP_VANTAGENS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEP_VIGÊNCIA_BOLETO":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PERDAO_DE_DIVIDAS":{"produto":"Cobrança","motivo":"Acordo de Dívidas","submotivo":"-"},"PLANOS-PARCELAMENTO":{"produto":"Mandala","motivo":"Fatura","submotivo":"Parcelamento de Fatura"},"PROCON":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"RECHAMADA":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"SAUDE_PROTEGIDA_ADESÃO":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Aquisição e Condições"},"SAUDE_PROTEGIDA_ASSISTÊNCIA":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_BENEFICIOS":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_BENEFÍCIOS":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_CANCELAMENTO":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Cancelamento"},"SAUDE_PROTEGIDA_COBERTURAS":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_DEFINIÇÃO":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_ESTORNO":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_PLANOS":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_PROB_PGTO":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_SINISTRO":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SAUDE_PROTEGIDA_VIGENCIA":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Orientações Gerais"},"SOLICITAR-CARTAO":{"produto":"Mandala","motivo":"Cartão Físico","submotivo":"Solicitação"},"TELEFONIA_ACORDO_PAGEMANAPAY":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações de Contato","submotivo":"-"},"TELEFONIA_CANAIS":{"produto":"Emana Pay","motivo":"Orientações de Contato","submotivo":"-"},"TELEFONIA_REDES_SOCIAIS":{"produto":"Emana Pay","motivo":"Instagram","submotivo":"-"},"TELEFONIA_URA_SEGUROS":{"produto":"Seguros","motivo":"Orientações de Contato","submotivo":"-"},"TRANSACOES":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"-"},"TRANSACOES_ADICIONAR_DINHEIRO":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Adicionar Dinheiro"},"TRANSACOES_COMPROVANTES":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Comprovantes"},"TRANSACOES_LINK_BIOMETRIA":{"produto":"Link de Pagamento","motivo":"Biometria","submotivo":"-"},"TRANSACOES_LINK_GERAL":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"TRANSACOES_LINK_GERAR":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"Gerar Link"},"TRANSACOES_LINK_INDISPONIVEL":{"produto":"Link de Pagamento","motivo":"Erro","submotivo":"Não Consegue Gerar Link"},"TRANSACOES_LINK_LIMITE":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"Limite"},"TRANSACOES_LINK_NEGADO":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"TRANSACOES_LINK_PGTO":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"TRANSACOES_LINK_PREMISSAS":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"TRANSACOES_LINK_RECEBIMENTO":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"TRANSACOES_PAGAMENTO_BOLETO":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"TRANSACOES_PAGAMENTO_CONTAS":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"TRANSACOES_PAGAMENTO_ERRO":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Erro"},"TRANSACOES_PIX_AUTOMATICO":{"produto":"PIX","motivo":"Orientações Gerais","submotivo":"PIX Automático"},"TRANSACOES_PIX_BLOQ_CAUTELAR":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio BACENJUD"},"TRANSACOES_PIX_CHAVE":{"produto":"PIX","motivo":"Chave PIX","submotivo":"-"},"TRANSACOES_PIX_COPIA_COLA":{"produto":"PIX","motivo":"Orientações Gerais","submotivo":"Copia e Cola"},"TRANSACOES_PIX_DESTINATARIO":{"produto":"PIX","motivo":"Transação","submotivo":"Destinatário Incorreto"},"TRANSACOES_PIX_ERRO_AO_TRANSFERIR":{"produto":"PIX","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"TRANSACOES_PIX_EXCLUSAO":{"produto":"PIX","motivo":"Chave PIX","submotivo":"Exclusão de Chave"},"TRANSACOES_PIX_INF_GERAIS":{"produto":"PIX","motivo":"Orientações Gerais","submotivo":"-"},"TRANSACOES_PIX_LIMITE":{"produto":"PIX","motivo":"Transação","submotivo":"Limite Transacional"},"TRANSACOES_PIX_MED":{"produto":"PIX","motivo":"MED","submotivo":"Golpe"},"TRANSACOES_PIX_PORTABILIDADE":{"produto":"PIX","motivo":"Chave PIX","submotivo":"Portabilidade"},"TRANSACOES_PIX_QRCODE":{"produto":"PIX","motivo":"Orientações Gerais","submotivo":"QR Code"},"TRANSACOES_PIX_RECEBER":{"produto":"PIX","motivo":"Transação","submotivo":"Informações"},"TRANSACOES_PIX_RECORRENTE_GERENCIAR":{"produto":"PIX","motivo":"Orientações Gerais","submotivo":"Recorrência"},"TRANSACOES_PIX_SAQUE_TROCO":{"produto":"PIX","motivo":"Orientações Gerais","submotivo":"Saque Troco"},"TRANSACOES_PIX_TRANSFERENCIA":{"produto":"PIX","motivo":"Orientações Gerais","submotivo":"-"},"TRANSACOES_RECARGA_CELULAR":{"produto":"Conta","motivo":"Recarga de Celular / SPTrans / Vale-Compras","submotivo":"Orientações Gerais"},"TRANSACOES_SAQUE_ERRO":{"produto":"Conta","motivo":"Saque","submotivo":"-"},"TRANSACOES_SAQUE_NAO_SAIU":{"produto":"Conta","motivo":"Saque","submotivo":"-"},"TRANSACOES_SAQUE_REALIZAR":{"produto":"Conta","motivo":"Saque","submotivo":"-"},"TRANSACOES_TRANSFERENCIA":{"produto":"Conta","motivo":"Transação","submotivo":"Orientações Gerais"},"TRANSBORDO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"TRANSFERIR_PARA_CARTAO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"TRANSFERIR_PARA_CONTA":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"TRANSFERIR_PARA_COSMETICOS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"ULTIMAS_TRANSACOES":{"produto":"Conta","motivo":"Transação","submotivo":"Orientações Gerais"},"VENDA_DIGITAL":{"produto":"Subadquirência","motivo":"Comissão RN/Minha Loja","submotivo":"-"},"VENDA_DIGITAL_COMISSAO":{"produto":"Subadquirência","motivo":"Comissão RN/Minha Loja","submotivo":"-"},"VENDA_DIGITAL_ESPACO":{"produto":"Subadquirência","motivo":"Comissão RN/Minha Loja","submotivo":"-"},"VENDA_DIGITAL_MINHA_LOJA":{"produto":"Subadquirência","motivo":"Comissão RN/Minha Loja","submotivo":"-"},"VENDA_DIGITAL_CRIADORES_AFILIADOS":{"produto":"Subadquirência","motivo":"Comissão Afiliados","submotivo":"-"},"FATURA_PROTEGIDA_DOC_CONTRATO":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"FATURA_PROTEGIDA_COBERTURAS":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"FATURA_PROTEGIDA_DESCONHECE":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"CAMPANHA_MINHA_LOJA_EMANA_PAY":{"produto":"Minha Loja","motivo":"Campanhas","submotivo":"-"},"BENE_VERSAO_ATUAL":{"produto":"Emana Pay Benefícios","motivo":"Orientações Gerais","submotivo":"-"},"FATURA_PROTEGIDA_ESTORNO":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Estorno"},"IA_RETENCAO_TRANSBORDO_PEP":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"PEP_CONSULTA_CONTRATOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Consulta de Contratos","submotivo":"-"},"| SEND_OTP_CODE |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_SOLICITACAO_TOKEN":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_SEGURANCA_TOKEN":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_VALIDACAO_TOKEN":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TOKEN_VALIDADO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TOKEN_INVALIDO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"PEP_CONSULTA_BOLETOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Consulta de Boletos"},"PEP_CODIGO_BOLETO":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Código Boleto"},"APP_DOWNLOAD_ANONIMO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"CONTA_ABERTURA_ANONIMO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"APP_CADASTRO_ANONIMO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"CANAIS_ANONIMO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"LOGIN_OTP":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"LOGIN_BIO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"IA_TRANSBORDO_WHATS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"CONTA_DEFINICAO_ANONIMO":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"APOIO_TIPO_BOLETOS":{"produto":"Cobrança","motivo":"Tipos de Boleto","submotivo":"-"},"IA_PERDAO_DIVIDA":{"produto":"Cobrança","motivo":"Acordo de Dívida","submotivo":"-"},"APOIO_AUMENTO_LIMITE":{"produto":"Pag Emana Pay (PEP)","motivo":"Limite","submotivo":"Aumento Limite"},"PEP_AUMENTO_LIMITE":{"produto":"Pag Emana Pay (PEP)","motivo":"Limite","submotivo":"Aumento Limite"},"IA_FAQ_QUESTIONS":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"PEP_CONSULTA_LIMITE":{"produto":"Pag Emana Pay (PEP)","motivo":"Limite","submotivo":"Consulta Limite"},"PEP_ELEGIBILIDADE":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Elegibilidade"},"CARTAO_AUMENTO_LIMITE":{"produto":"Mandala","motivo":"Limite","submotivo":"Aumento Limite"},"CARTAO_CONSULTA_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"CARTAO_COD_BARRAS":{"produto":"Mandala","motivo":"Fatura","submotivo":"Solicitação de Codigo de Barras"},"APOIO_TIPO_BOLETOS,IA_FAQ_QUESTIONS":{"produto":"Cobrança","motivo":"Tipos de Boleto","submotivo":"-"},"IA_FAQ_QUESTIONS,CARTAO_CONSULTA_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"CARTAO_DETALHES_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"PEP_DETALHES_CONTRATO":{"produto":"Pag Emana Pay (PEP)","motivo":"Consulta de Contratos","submotivo":"-"},"IA_FAQ_QUESTIONS,CREDITO_SOLICITACAO":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"GERAR_LINK_VENDA":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Gerar Link"},"IA_SEGURANCA_REENVIO_TOKEN":{"produto":"WhatsApp","motivo":"Token","submotivo":"-"},"PEP_ANTECIPACAO_PAGTO":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"},"CREDITO_SOLICITACAO,IA_FAQ_QUESTIONS":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"CARTAO_FECHAMENTO_FATURA":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"CARTAO_CONSULTA_FATURA,IA_FAQ_QUESTIONS":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"CARTAO_DETALHES_ESPECIF.":{"produto":"Mandala","motivo":"Fatura","submotivo":"Consulta Fatura"},"GERAR_PIX_VENDA":{"produto":"PIX","motivo":"Transação","submotivo":"Gerar PIX"},"APOIO_RECEBER_VENDA":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"Receber Venda"},"PEP_CONSULTA_LIMITE,PEP_CONSULTA_CONTRATOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Limite","submotivo":"Consulta Limite"},"PEP_CONSULTA_LIMITE,PEP_AUMENTO_LIMITE":{"produto":"Pag Emana Pay (PEP)","motivo":"Limite","submotivo":"Aumento Limite"},"CARTAO_COMPRA_NEGADA,CARTAO_DETALHES_ESPECIF.":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"APOIO_RENEG_EMANAPAY":{"produto":"Cobrança","motivo":"Acordo de Dívida","submotivo":"-"},"PEP_ACORDO_LISTA_BOLETOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Lista de Boletos"},"PEP_ACORDO_CONSULTA_MODALIDADES":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Consulta de Modalidades"},"PEP_ACORDO_SIMULACAO":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Simulação de Acordo"},"PEP_ACORDO_CONFIRMA_SIMULACAO":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Confirmação de Simulação"},"PEP_ACORDO_GERENCIAL_EFETIVADO":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Acordo Efetivado"},"PEP_ACORDO_NOVACAO_EFETIVADO":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Novação Efetivada"},"PEP_PAGAMENTO_NAO_BAIXADO":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Não Baixado"},"PEP_ANTECIPAR_PARCELA":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"},"PEP_BOLECODE":{"produto":"Pag Emana Pay (PEP)","motivo":"Boleto","submotivo":"Bolecode / Pix"},"PEP_NEGOCIACAO_ACORDO":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Negociação de Acordo"},"PEP_NEGOCIACAO_BOLETOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Negociação de Boletos"},"PEP_NEGOCIACAO_DIVIDA":{"produto":"Pag Emana Pay (PEP)","motivo":"Acordo / Negociação","submotivo":"Negociação de Dívida"},"PEP_GESTAO_PEDIDOS":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Consulta de Pedidos"},"PAGEMANAPAY":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"},"PEP":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"-"}};
const SEED_DEPARA_CENTRAL = {"solicitação | auto serviço:: gerar pix | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"solicitação | auto serviço:: gerar pix |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"ativo |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"ativo |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"improdutiva |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"improdutiva |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"informação |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"informação |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"reclamação |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"reclamação |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"solicitação |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"solicitação |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"informação |  | antecipação de valores":{"produto":"Mandala","motivo":"Fatura","submotivo":"Antecipação Parcela"},"informação | | antecipação de valores":{"produto":"Mandala","motivo":"Fatura","submotivo":"Antecipação Parcela"},"informação |  | detalhamento de extrato":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Detalhamento de Extrato"},"informação | | detalhamento de extrato":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Detalhamento de Extrato"},"informação |  | informações /orientações sobre o portal logista":{"produto":"Portal Lojista","motivo":"Orientações Gerais","submotivo":"-"},"informação | | informações /orientações sobre o portal logista":{"produto":"Portal Lojista","motivo":"Orientações Gerais","submotivo":"-"},"reclamação |  | link de pagamento - transação negada antifraude":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"reclamação | | link de pagamento - transação negada antifraude":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"reclamação |  | link de pagamento - valor não recebido/recebido incorretamente":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Valor Não Recebido"},"reclamação | | link de pagamento - valor não recebido/recebido incorretamente":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Valor Não Recebido"},"informação |  | orientação alteração de senha":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Orientações Gerais"},"informação | | orientação alteração de senha":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Orientações Gerais"},"informação |  | transferência de chamada para emana pay":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"informação | | transferência de chamada para emana pay":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"solicitação | auto serviço | gerar link de pagamento":{"produto":"Auto Serviço","motivo":"Link de Pagamento","submotivo":"Orientações Gerais"},"solicitação | auto serviço::gerar link de pagamento | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"solicitação | auto serviço::gerar link de pagamento |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"informação | portal lojista | antecipação de valores":{"produto":"Thundera","motivo":"Fatura","submotivo":"Antecipação Parcela"},"aplicativo | - | -":{"produto":"Aplicativo","motivo":"Não Especificado","submotivo":"-"},"atividade de consultoria | - | -":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"link de pagamento | - | -":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"não se aplica | - | -":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"conta | agenda pay | boletos não refletidos na agenda":{"produto":"Conta","motivo":"Agenda Pay","submotivo":"Erro"},"reclamação | app | agenda de pagamentos / dda":{"produto":"Conta","motivo":"Agenda Pay/DDA","submotivo":"Erro"},"dúvida | app | assuntos gerais":{"produto":"Aplicativo","motivo":"Não Especificado","submotivo":"-"},"informação | app | assuntos gerais":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"reclamação | app | assuntos gerais":{"produto":"Aplicativo","motivo":"Não Especificado","submotivo":"-"},"sugestão | app | assuntos gerais":{"produto":"Aplicativo","motivo":"Não Especificado","submotivo":"-"},"informação | app | cadastro finalizado - prazo de 3 dias":{"produto":"Conta","motivo":"Onboarding","submotivo":"Prazo de ativação (3 dias)"},"reclamação | app | cadastro finalizado - prazo de 3 dias expirado":{"produto":"Conta","motivo":"Onboarding","submotivo":"Prazo de ativação (3 dias)"},"reclamação | app | comprovantes - erro na consulta/geração":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"reclamação | app | erro ao efetivar transações financeiras - pix":{"produto":"PIX","motivo":"Erro","submotivo":"Erro"},"dúvida | app | erro ao efetivar transações financeiras - transferência e pagamento de contas":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"reclamação | app | erro ao efetivar transações financeiras - transferência e pagamento de contas":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"reclamação | app | erro ao efetivar transações financeiras (pix, transferência, pagamento de contas...)":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"dúvida | app | erro ao instalar o app":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Instalação do App"},"informação | app | erro app - falha doc/selfie":{"produto":"Conta","motivo":"Onboarding","submotivo":"Doc / Selfie"},"reclamação | app | erro app - falha doc/selfie":{"produto":"Conta","motivo":"Onboarding","submotivo":"Doc / Selfie"},"reclamação | app | erro do app - não responde/trava – conta sem bloqueio":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"reclamação | app | erro envio de documentação via app":{"produto":"Conta","motivo":"Onboarding","submotivo":"Doc / Selfie"},"reclamação | app | erro na finalização do cadastro - spds sem bloqueio":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"dúvida | app | erro no app - navegação":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"informação | app | erro no app - navegação":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"reclamação | app | erro no app - navegação":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"reclamação | app | lentidão ao utilizar o app":{"produto":"Aplicativo","motivo":"Lentidão","submotivo":"-"},"informação | app | meus sonhos":{"produto":"Conta","motivo":"Meus Sonhos","submotivo":"Orientações Gerais"},"reclamação | app | não consegue alterar senha":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Erro Alteração Senha"},"reclamação | app | não consegue alterar senha - login":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Erro Alteração Senha"},"reclamação | app | não consegue desbloquear cartão - 1ª via":{"produto":"Cartão Físico","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio / Desbloqueio pelo App"},"reclamação | app | não consegue gerar link de pagamento":{"produto":"Link de Pagamento","motivo":"Erro","submotivo":"Não Consegue Gerar Link"},"reclamação | app | não consegue realizar alteração de senha do cartão via app":{"produto":"Cartão Físico","motivo":"Senha","submotivo":"Erro no Processo de Alteração"},"reclamação | app | não recebe sms/e-mail":{"produto":"Conta","motivo":"Onboarding","submotivo":"Não Recebe SMS / Email"},"reclamação | app | notificações do app":{"produto":"Aplicativo","motivo":"Notificação","submotivo":"-"},"informação | app | orientações gerais sobre app e suas funcionalidades":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"informação | app | orientações para alteração de senha":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Orientações Gerais"},"reclamação | app | orientações para alteração de senha":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Orientações Gerais"},"reclamação | app | problemas com o programa emana pay+":{"produto":"Conta","motivo":"Emana Pay +","submotivo":"Erro"},"informação | app | programa emana pay+":{"produto":"Conta","motivo":"Emana Pay +","submotivo":"Orientações Gerais"},"informação | app | sem opnião formada sobre o app":{"produto":"Aplicativo","motivo":"Não Especificado","submotivo":"-"},"informação | app | tentativas diárias excedidas":{"produto":"Aplicativo","motivo":"Login","submotivo":"Tentativas Diárias Excedidas"},"reclamação | app | tentativas diárias excedidas":{"produto":"Aplicativo","motivo":"Login","submotivo":"Tentativas Diárias Excedidas"},"informação | app | vamos tentar de novo - validação de dispositivo":{"produto":"Aplicativo","motivo":"Validação de dispositivo","submotivo":"Erro"},"reclamação | app | vamos tentar de novo - validação de dispositivo":{"produto":"Aplicativo","motivo":"Validação de dispositivo","submotivo":"Erro"},"informação | app emana pay benefícios | consulta de saldo":{"produto":"Emana Pay Benefícios","motivo":"Saldo","submotivo":"Consulta"},"informação | app emana pay benefícios | consulta transações":{"produto":"Emana Pay Benefícios","motivo":"Transação","submotivo":"Consulta"},"reclamação | app emana pay benefícios | erro ao alterar senha":{"produto":"Emana Pay Benefícios","motivo":"Senha","submotivo":"Erro Alteração Senha"},"reclamação | app emana pay benefícios | erro ao atualizar dados cadastrais no app":{"produto":"Emana Pay Benefícios","motivo":"Instabilidade / Indisponibilidade","submotivo":"Erro alteração cadastral"},"reclamação | app emana pay benefícios | erro ao efetivar pagamentos e transferências":{"produto":"Emana Pay Benefícios","motivo":"Transação","submotivo":"Erro"},"informação | app emana pay benefícios | erro navegação app":{"produto":"Emana Pay Benefícios","motivo":"Navegação","submotivo":"Erro"},"reclamação | app emana pay benefícios | erro navegação app":{"produto":"Emana Pay Benefícios","motivo":"Navegação","submotivo":"Erro"},"informação | app emana pay benefícios | instabilidade app":{"produto":"Emana Pay Benefícios","motivo":"Instabilidade / Indisponibilidade","submotivo":"Não Consegue Acessar"},"informação | app emana pay benefícios | orientações atualização dados cadastrais no app":{"produto":"Emana Pay Benefícios","motivo":"","submotivo":""},"informação | app emana pay benefícios | orientações para alteração de senha":{"produto":"Emana Pay Benefícios","motivo":"Orientações Gerais","submotivo":"-"},"informação | app emana pay benefícios | orientações sobre processo de onboarding":{"produto":"Emana Pay Benefícios","motivo":"Onboarding","submotivo":"Orientações Gerais"},"reclamação | app emana pay benefícios | problemas com emissão do cartão":{"produto":"Emana Pay Benefícios","motivo":"Emissão do Cartão","submotivo":"Problemas com Emissão do Cartão"},"informação | app emana pay benefícios | transferência de saldo":{"produto":"Emana Pay Benefícios","motivo":"Saldo","submotivo":"Transferência de Saldo"},"reclamação | app pj | erro ao efetivar transações financeiras":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"informação | app pj | erro no app - navegação":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"reclamação | app pj | erro no app - navegação":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"solicitação | app pj | incluir loja no app":{"produto":"Aplicativo","motivo":"Não Especificado","submotivo":"-"},"informação | app pj | informações sobre funcionalidades do app":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"informação | auto serviço | informação de auto serviço":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"terminal pos | bateria | -":{"produto":"Terminal POS","motivo":"Bateria","submotivo":"-"},"aproxima aê | bloqueio / desbloqueio | -":{"produto":"Aproxima Aê","motivo":"Bloqueio / Desbloqueio","submotivo":"-"},"pag emana pay | boleto | vencimento no fim de semana":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Vencimento no Fim de Semana"},"solicitação | cadastro | alteração cadastral - não realizada":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cadastro | alteração cadastral - solicitada":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cadastro | alteração cadastral realizada":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cadastro | alteração de dados cadastrais":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cadastro | alteração de e-mail":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cadastro | alteração de telefone celular":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cadastro | alteração endereço/envio bobina":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"reclamação | cadastro | erro na finalização do cadastro":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"informação | cadastro | informações cadastro / atualização cadastral pelo app":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Atualização Via App"},"solicitação | cadastro | ocupado":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"informação | cadastro | orientações atualização cadastral via app":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Atualização Via App"},"informação | campanha | informação sobre campanhas":{"produto":"Campanhas","motivo":"Informações - Campanhas","submotivo":"PF"},"reclamação | campanha | problemas com campanhas - pf":{"produto":"Campanhas","motivo":"Problema - Campanhas","submotivo":"PF"},"conta | cancelamento | não consegue finalizar":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"reclamação | cartão de crédito | dda não baixado após pagamento":{"produto":"Mandala","motivo":"Fatura","submotivo":"Aberto em DDA"},"solicitação | cartão de crédito | declaração quitação de débitos":{"produto":"Mandala","motivo":"Declaração Quitação de Débitos","submotivo":"-"},"informação | cartão de crédito | dúvidas sobre negativação":{"produto":"Mandala","motivo":"Orientações Gerais","submotivo":"-"},"informação | cartão de crédito | 2ª via da fatura":{"produto":"Mandala","motivo":"Fatura","submotivo":"Envio de 2ª via"},"informação | cartão de crédito | antecipação de parcela":{"produto":"Mandala","motivo":"Fatura","submotivo":"Antecipação Parcela"},"informação | cartão de crédito | antecipação do pagamento de fatura":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Antecipado"},"solicitação | cartão de crédito | aumento de limite":{"produto":"Mandala","motivo":"Limite","submotivo":"Limite Insuficiente/Solic Aumento"},"solicitação | cartão de crédito | cancelamento cartão de crédito":{"produto":"Mandala","motivo":"Cancelamento","submotivo":"Solicitação"},"solicitao | cartão de crédito | cancelamento cartão de crédito":{"produto":"Mandala","motivo":"Cancelamento","submotivo":"Solicitação"},"reclamação | cartão de crédito | cobrança de juros":{"produto":"Mandala","motivo":"Taxas / Tarifas / Juros / Impostos","submotivo":"-"},"informação | cartão de crédito | cobrança de tarifas":{"produto":"Mandala","motivo":"Taxas / Tarifas / Juros / Impostos","submotivo":"-"},"informação | cartão de crédito | como e onde fazer a adesão do cartão de crédito":{"produto":"Mandala","motivo":"Aquisição e Condições","submotivo":"-"},"reclamação | cartão de crédito | compras não reconhecidos na fatura":{"produto":"Mandala","motivo":"Fatura","submotivo":"Cobrança Indevida"},"reclamação | cartão de crédito | compras negadas ou não processadas":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"solicitação | cartão de crédito | habilitar cartão de crédito":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"informação | cartão de crédito | habilitar cartão via app":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"informação | cartão de crédito | motivo da compra ter sido negada":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"informação | cartão de crédito | onde usar o cartão de crédito":{"produto":"Mandala","motivo":"Uso exclusivo no Capta","submotivo":"-"},"informação | cartão de crédito | pagamento de fatura":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"reclamação | cartão de crédito | pagamento em duplicidade":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Duplicado"},"informação | cartão de crédito | parcelamento de fatura":{"produto":"Mandala","motivo":"Fatura","submotivo":"Parcelamento de Fatura"},"solicitação | cartão de crédito | parcelamento de fatura":{"produto":"Mandala","motivo":"Fatura","submotivo":"Parcelamento de Fatura"},"informação | cartão de crédito | processo de adesão no app":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"reclamação | cartão de crédito | transação negada antifraude":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"informação | cartão físico | info sobre uso do cartão":{"produto":"Cartão Físico","motivo":"Orientações Gerais","submotivo":"-"},"reclamação | cartão físico | não recebimento do cartão":{"produto":"Cartão Físico","motivo":"Emissão do Cartão","submotivo":"Não Recebimento Via"},"solicitação | cartão físico | não recebimento do cartão":{"produto":"Cartão Físico","motivo":"Emissão do Cartão","submotivo":"Não Recebimento Via"},"informação | cartão físico | orientações bloqueio/desbloqueio via app":{"produto":"Cartão Físico","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio / Desbloqueio pelo App"},"informação | cartão físico | status do envio do cartão":{"produto":"Cartão Físico","motivo":"Emissão do Cartão","submotivo":"Status Envio"},"solicitação | cartão virtual | cancelamento do cartão virtual":{"produto":"Cartão Virtual","motivo":"Cancelamento","submotivo":"-"},"reclamação | cobrança | negativação indevida":{"produto":"Cobrança","motivo":"Cobrança Indevida","submotivo":"-"},"reclamação | cobrança | problemas com assessoria de cobrança":{"produto":"Cobrança","motivo":"Problema com Assessoria de Cobrança","submotivo":"-"},"subadquirência | comissão rn | valor não recebido":{"produto":"Subadquirência","motivo":"Comissão RN/Minha Loja","submotivo":"Valor Não Recebido"},"solicitação | conta | bacenjud - número processo":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio BACENJUD"},"reclamação | conta | bloqueio de conta":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Conta Bloqueada"},"reclamação | conta | conta bloqueada – política de risco":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio Política de Risco"},"informação | conta | detalhamento de extrato":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Detalhamento de Extrato"},"reclamação | conta | encerramento da conta":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"solicitação | conta | encerramento da conta":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"informação | conta | informe de rendimentos":{"produto":"Conta","motivo":"Informe de Rendimentos","submotivo":"Orientações Gerais"},"solicitação | conta | informe de rendimentos":{"produto":"Conta","motivo":"Informe de Rendimentos","submotivo":"Solicitação"},"informação | conta | orientações gerais sobre funcionalidades da conta":{"produto":"Conta","motivo":"Orientações Gerais","submotivo":"-"},"solicitação | conta | reativação da conta":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Reativação"},"reclamação | conta | transações não reconhecidas na conta":{"produto":"Conta","motivo":"Transação","submotivo":"Contestação de Valores"},"reclamação | conta | transações reconhecidas (possível golpe)":{"produto":"Conta","motivo":"Transação","submotivo":"Contestação de Valores"},"informação | pagemanapay | acordo":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Consulta de Pedidos"},"informação | pagemanapay | boleto - orientações sobre emissão do boleto":{"produto":"Pag Emana Pay (PEP)","motivo":"Boleto","submotivo":"Envio de 2ª via"},"reclamação | pagemanapay | problemas com antecipação":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"},"reclamação | pagemanapay | problemas pagamento - boleto pago não baixado":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Não Baixado"},"solicitação | pagemanapay | prorrogação de vencimento":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Prorrogação de Vencimento"},"informação | saúde protegida | adesão saúde protegida":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Aquisição e Condições"},"informação | saúde protegida | cancelamento saúde protegida":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Cancelamento"},"solicitação | saúde protegida | cancelamento saúde protegida":{"produto":"Seguros","motivo":"Saúde Protegida","submotivo":"Cancelamento"},"informação | seguro | adesão seguro estoque+casa":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Aquisição e Condições"},"informação | seguro | cancelamento seguro estoque+casa":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Cancelamento"},"solicitação | seguro | cancelamento seguro estoque+casa":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Cancelamento"},"informação | seguro | cobertura seguro estoque+casa":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Cobertura"},"reclamação | seguro | desconhecimento de seguro":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Desconhecimento do Seguro"},"solicitação | seguro | estorno seguro estoque+casa":{"produto":"Seguros","motivo":"Estoque + Casa","submotivo":"Estorno"},"informação | tap to phone | como aderir e condições":{"produto":"Aproxima Aê","motivo":"Aquisição e Condições","submotivo":"-"},"informação | tap to phone | como utilizar":{"produto":"Aproxima Aê","motivo":"Usabilidade","submotivo":"Orientações Gerais"},"reclamação | tap to phone | compra negada":{"produto":"Aproxima Aê","motivo":"Transação","submotivo":"Negada"},"reclamação | tap to phone | venda não recebida":{"produto":"Aproxima Aê","motivo":"Transação","submotivo":"Venda não recebida"},"link de pagamento | taxas / juros / tarifas / impostos | -":{"produto":"Link de Pagamento","motivo":"Taxas / Tarifas / Juros / Impostos","submotivo":"Informação"},"informação | transações | chave pix suspeita":{"produto":"PIX","motivo":"Chave PIX","submotivo":"Suspeita"},"reclamação | transações | erro ao gerar link de pagamento":{"produto":"Link de Pagamento","motivo":"Erro","submotivo":"Não Consegue Gerar Link"},"solicitação | transações | exclusão da chave pix":{"produto":"PIX","motivo":"Chave PIX","submotivo":"Exclusão de Chave"},"reclamação | transações | link de pagamento - cancelamento de compra":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Cancelamento da Compra"},"informação | transações | link de pagamento - informação sobre valor recebido":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"Informação Valor Recebido"},"reclamação | transações | link de pagamento - transação negada antifraude":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"reclamação | transações | link de pagamento - valor não recebido/recebido incorretamente":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Valor Não Recebido"},"informação | transações | pix - aumento de limite":{"produto":"PIX","motivo":"Transação","submotivo":"Limite Transacional"},"solicitação | transações | pix - aumento de limite":{"produto":"PIX","motivo":"Transação","submotivo":"Limite Transacional"},"reclamação | transações | pix - destinatário incorreto":{"produto":"PIX","motivo":"Transação","submotivo":"Destinatário Incorreto"},"informação | transações | pix - informações sobre o pix":{"produto":"PIX","motivo":"Transação","submotivo":"Informações"},"informação | transações | pix - portabilidade":{"produto":"PIX","motivo":"Chave PIX","submotivo":"Portabilidade"},"reclamação | transações | pix - valor saiu da conta natura mas não chegou na conta destino":{"produto":"PIX","motivo":"Transação","submotivo":"Valor Não Recebido"},"reclamação | transações | pix - valor saiu do banco emissor, mas não chegou na conta natura pay":{"produto":"PIX","motivo":"Transação","submotivo":"Valor Não Recebido"},"informação | transações | saque - orientações para a realização de saque":{"produto":"Conta","motivo":"Saque","submotivo":"Orientações Gerais"},"reclamação | transações | transferência - problemas sobre transferência de valores":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"cartão de crédito - aumento de limite |  | ":{"produto":"Mandala","motivo":"Limite","submotivo":"Limite Insuficiente/Solic Aumento"},"cartão de crédito - aumento de limite | |":{"produto":"Mandala","motivo":"Limite","submotivo":"Limite Insuficiente/Solic Aumento"},"cartão de crédito - pagamento de fatura |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"cartão de crédito - pagamento de fatura | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"cartão de crédito - pagamento de fatura duplicado |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Duplicado"},"cartão de crédito - pagamento de fatura duplicado | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Duplicado"},"cartão de crédito - pagamento de fatura não processado |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Não Baixado"},"cartão de crédito - pagamento de fatura não processado | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Não Baixado"},"cartão de crédito - problemas com assessoria de cobrança |  | ":{"produto":"Cobrança","motivo":"Problemas com Assessoria de Cobrança","submotivo":"-"},"cartão de crédito - problemas com assessoria de cobrança | |":{"produto":"Cobrança","motivo":"Problemas com Assessoria de Cobrança","submotivo":"-"},"\"cartão de crédito - problemas com menu \"\"minhas faturas\"\"\" |  | ":{"produto":"Mandala","motivo":"Menu Minhas Faturas","submotivo":"Erro"},"\"cartão de crédito - problemas com menu \"\"minhas faturas\"\" | |\"":{"produto":"Mandala","motivo":"Menu Minhas Faturas","submotivo":"Erro"},"conta bloqueada - spd 15 |  | ":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Conta Bloqueada"},"conta bloqueada - spd 15 | |":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Conta Bloqueada"},"conta bloqueada - spd 25 |  | ":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Conta Bloqueada"},"conta bloqueada - spd 25 | |":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Conta Bloqueada"},"desinteresse comercial |  | ":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Desinteresse Comercial"},"desinteresse comercial | |":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Desinteresse Comercial"},"encerramento de conta |  | ":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"encerramento de conta | |":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"erro ao acessar o app |  | ":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Não Consegue Acessar"},"erro ao acessar o app | |":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Não Consegue Acessar"},"improdutiva | engano |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"improdutiva | engano | |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"improdutiva | linha muda |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"improdutiva | linha muda | |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"improdutiva | queda do contato |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"improdutiva | queda do contato | |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"informação | app | orientações gerais sobre app e suas funcionalidades |  | ":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"informação | app | orientações gerais sobre app e suas funcionalidades | |":{"produto":"Aplicativo","motivo":"Orientações Gerais","submotivo":"-"},"informação | app | orientações para alteração de senha |  | ":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Orientações Gerais"},"informação | app | orientações para alteração de senha | |":{"produto":"Aplicativo","motivo":"Senha","submotivo":"Orientações Gerais"},"informação | cartão de crédito | antecipação de parcela |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Antecipado"},"informação | cartão de crédito | antecipação de parcela | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Pagamento Antecipado"},"informação | cartão de crédito | funcionalidades do cartão de crédito no app |  | ":{"produto":"Mandala","motivo":"Orientações Gerais","submotivo":"Funcionalidades do cartão no app"},"informação | cartão de crédito | funcionalidades do cartão de crédito no app | |":{"produto":"Mandala","motivo":"Orientações Gerais","submotivo":"Funcionalidades do cartão no app"},"informação | cartão de crédito | pagamento de fatura |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"informação | cartão de crédito | pagamento de fatura | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Orientações sobre Pagamento"},"informação | cartão de crédito | parcelamento de fatura |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Parcelamento de Fatura"},"informação | cartão de crédito | parcelamento de fatura | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Parcelamento de Fatura"},"informação | cartão de crédito| habilitar cartão via app |  | ":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"informação | cartão de crédito| habilitar cartão via app | |":{"produto":"Mandala","motivo":"Habilitar Cartão","submotivo":"Via App"},"informação | conta | detalhamento de extrato |  | ":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Detalhamento de Extrato"},"informação | conta | detalhamento de extrato | |":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Detalhamento de Extrato"},"informação | tap to phone | como aderir e condições |  | ":{"produto":"Aproxima Aê","motivo":"Aquisição e Condições","submotivo":"-"},"informação | tap to phone | como aderir e condições | |":{"produto":"Aproxima Aê","motivo":"Aquisição e Condições","submotivo":"-"},"informação | tap to phone | consulta vendas recebidas ou negadas |  | ":{"produto":"Aproxima Aê","motivo":"Extrato","submotivo":"Histórico de Vendas"},"informação | tap to phone | consulta vendas recebidas ou negadas | |":{"produto":"Aproxima Aê","motivo":"Extrato","submotivo":"Histórico de Vendas"},"informação | transações | link de pagamento - informação sobre valor recebido |  | ":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"Informação Valor Recebido"},"informação | transações | link de pagamento - informação sobre valor recebido | |":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"Informação Valor Recebido"},"informação | transações | link de pagamento - orientações sobre link de pagamento |  | ":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"informação | transações | link de pagamento - orientações sobre link de pagamento | |":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"informação | transações | link de pagamento - transação negada outros motivos |  | ":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"informação | transações | link de pagamento - transação negada outros motivos | |":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"informação | transações | pagamento de conta - informações sobre pagamento de contas |  | ":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"informação | transações | pagamento de conta - informações sobre pagamento de contas | |":{"produto":"Conta","motivo":"Pagamento de Contas","submotivo":"Informaçoes sobre pagamento de contas"},"informação | transações | pix - informações sobre o pix |  | ":{"produto":"PIX","motivo":"Transação","submotivo":"Informações"},"informação | transações | pix - informações sobre o pix | |":{"produto":"PIX","motivo":"Transação","submotivo":"Informações"},"link de pagamento - cancelamento |  | ":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Cancelamento da Compra"},"link de pagamento - cancelamento | |":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Cancelamento da Compra"},"link de pagamento - transação negada |  | ":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"link de pagamento - transação negada | |":{"produto":"Link de Pagamento","motivo":"Transação","submotivo":"Negada"},"link de pagamento (informações gerais) |  | ":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"link de pagamento (informações gerais) | |":{"produto":"Link de Pagamento","motivo":"Orientações Gerais","submotivo":"-"},"link de pagamento indisponível |  | ":{"produto":"Link de Pagamento","motivo":"Instabilidade / Indisponibilidade","submotivo":"-"},"link de pagamento indisponível | |":{"produto":"Link de Pagamento","motivo":"Instabilidade / Indisponibilidade","submotivo":"-"},"onboarding - erro ao finalizar cadastro |  | ":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"onboarding - erro ao finalizar cadastro | |":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"onboarding negado |  | ":{"produto":"Conta","motivo":"Onboarding","submotivo":"Negado"},"onboarding negado | |":{"produto":"Conta","motivo":"Onboarding","submotivo":"Negado"},"problemas com campanhas |  | ":{"produto":"Campanhas","motivo":"Problema - Campanhas","submotivo":"PF"},"problemas com campanhas | |":{"produto":"Campanhas","motivo":"Problema - Campanhas","submotivo":"PF"},"reclamação | app | erro ao efetivar transações financeiras (pix, transferência, pagamento de contas...) |  | ":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"reclamação | app | erro ao efetivar transações financeiras (pix, transferência, pagamento de contas...) | |":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"reclamação | app | erro ao efetivar transações financeiras - pix |  | ":{"produto":"PIX","motivo":"Erro","submotivo":"Erro"},"reclamação | app | erro ao efetivar transações financeiras - pix | |":{"produto":"PIX","motivo":"Erro","submotivo":"Erro"},"reclamação | app | erro ao efetivar transações financeiras - transferência e pagamento de contas |  | ":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"reclamação | app | erro ao efetivar transações financeiras - transferência e pagamento de contas | |":{"produto":"Conta","motivo":"Transação","submotivo":"Erro ao Efetivar Transações Financeiras"},"reclamação | app | erro do app - não responde/trava – conta sem bloqueio |  | ":{"produto":"Aplicativo","motivo":"Instabilidade / Indisponibilidade","submotivo":"Não Responde / Trava"},"reclamação | app | erro do app - não responde/trava – conta sem bloqueio | |":{"produto":"Aplicativo","motivo":"Instabilidade / Indisponibilidade","submotivo":"Não Responde / Trava"},"reclamação | app | erro na finalização do cadastro - spds sem bloqueio |  | ":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"reclamação | app | erro na finalização do cadastro - spds sem bloqueio | |":{"produto":"Conta","motivo":"Onboarding","submotivo":"Erro - Finalização de cadastro"},"reclamação | app | erro no app - navegação |  | ":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"reclamação | app | erro no app - navegação | |":{"produto":"Aplicativo","motivo":"Erro","submotivo":"Navegação"},"reclamação | cartão de crédito | compras negadas ou não processadas |  | ":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"reclamação | cartão de crédito | compras negadas ou não processadas | |":{"produto":"Mandala","motivo":"Transação","submotivo":"Negada"},"reclamação | cartão de crédito | lançamentos com valores errados |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Cobrança Indevida"},"reclamação | cartão de crédito | lançamentos com valores errados | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Cobrança Indevida"},"reclamação | cartão de crédito | problemas com pagamento de fatura |  | ":{"produto":"Mandala","motivo":"Fatura","submotivo":"Problema com Pagamento"},"reclamação | cartão de crédito | problemas com pagamento de fatura | |":{"produto":"Mandala","motivo":"Fatura","submotivo":"Problema com Pagamento"},"reclamação | cartão virtual | transação negada - antifraude |  | ":{"produto":"Cartão Virtual","motivo":"Transação","submotivo":"Negada"},"reclamação | cartão virtual | transação negada - antifraude | |":{"produto":"Cartão Virtual","motivo":"Transação","submotivo":"Negada"},"reclamação | cobrança | problemas com assessoria de cobrança |  | ":{"produto":"Cobrança","motivo":"Problema com Assessoria de Cobrança","submotivo":"-"},"reclamação | cobrança | problemas com assessoria de cobrança | |":{"produto":"Cobrança","motivo":"Problema com Assessoria de Cobrança","submotivo":"-"},"reclamação | conta | conta bloqueada – política de risco |  | ":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio Política de Risco"},"reclamação | conta | conta bloqueada – política de risco | |":{"produto":"Conta","motivo":"Bloqueio / Desbloqueio","submotivo":"Bloqueio Política de Risco"},"reclamação | conta | transações reconhecidas (possível golpe) |  | ":{"produto":"Conta","motivo":"Transação","submotivo":"Contestação de Valores"},"reclamação | conta | transações reconhecidas (possível golpe) | |":{"produto":"Conta","motivo":"Transação","submotivo":"Contestação de Valores"},"reclamação | tap to phone | erro ao utilizar funcionalidade |  | ":{"produto":"Aproxima Aê","motivo":"Erro","submotivo":"Não Especificado"},"reclamação | tap to phone | erro ao utilizar funcionalidade | |":{"produto":"Aproxima Aê","motivo":"Erro","submotivo":"Não Especificado"},"reclamação | tap to phone | venda não recebida |  | ":{"produto":"Aproxima Aê","motivo":"Transação","submotivo":"Venda não recebida"},"reclamação | tap to phone | venda não recebida | |":{"produto":"Aproxima Aê","motivo":"Transação","submotivo":"Venda não recebida"},"reclamação | transações | pix - destinatário incorreto |  | ":{"produto":"PIX","motivo":"Transação","submotivo":"Destinatário Incorreto"},"reclamação | transações | pix - destinatário incorreto | |":{"produto":"PIX","motivo":"Transação","submotivo":"Destinatário Incorreto"},"reclamação | transações | pix - valor saiu do banco emissor, mas não chegou na conta emana pay |  | ":{"produto":"PIX","motivo":"Transação","submotivo":"Valor Não Recebido"},"reclamação | transações | pix - valor saiu do banco emissor, mas não chegou na conta emana pay | |":{"produto":"PIX","motivo":"Transação","submotivo":"Valor Não Recebido"},"saldo / extrato |  | ":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Orientações Gerais"},"saldo / extrato | |":{"produto":"Conta","motivo":"Extrato / Comprovantes","submotivo":"Orientações Gerais"},"seguros - solicitação de cancelamento |  | ":{"produto":"Seguros","motivo":"Cancelamento","submotivo":"Solicitação"},"seguros - solicitação de cancelamento | |":{"produto":"Seguros","motivo":"Cancelamento","submotivo":"Solicitação"},"solicitação | cadastro | alteração cadastral - solicitada |  | ":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cadastro | alteração cadastral - solicitada | |":{"produto":"Cadastro","motivo":"Dados Cadastrais","submotivo":"Solicitação de Alteração"},"solicitação | cartão de crédito | aumento de limite |  | ":{"produto":"Mandala","motivo":"Limite","submotivo":"Limite Insuficiente/Solic Aumento"},"solicitação | cartão de crédito | aumento de limite | |":{"produto":"Mandala","motivo":"Limite","submotivo":"Limite Insuficiente/Solic Aumento"},"solicitação | cartão de crédito | código de autorização |  | ":{"produto":"Mandala","motivo":"Código de Autorização","submotivo":"-"},"solicitação | cartão de crédito | código de autorização | |":{"produto":"Mandala","motivo":"Código de Autorização","submotivo":"-"},"solicitação | conta | encerramento da conta |  | ":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"solicitação | conta | encerramento da conta | |":{"produto":"Conta","motivo":"Encerramento / Reativação","submotivo":"Solicitação de Encerramento"},"solicitação | tap to phone | cancelamento e reembolso |  | ":{"produto":"Aproxima Aê","motivo":"Cancelamento e Reembolso","submotivo":"Solicitação"},"solicitação | tap to phone | cancelamento e reembolso | |":{"produto":"Aproxima Aê","motivo":"Cancelamento e Reembolso","submotivo":"Solicitação"},"solicitação | transações | pix - aumento de limite |  | ":{"produto":"PIX","motivo":"Transação","submotivo":"Limite Transacional"},"solicitação | transações | pix - aumento de limite | |":{"produto":"PIX","motivo":"Transação","submotivo":"Limite Transacional"},"transações reconhecidas (possível golpe) |  | ":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"transações reconhecidas (possível golpe) | |":{"produto":"Não se Aplica","motivo":"-","submotivo":"-"},"transferência não efetuada - pix |  | ":{"produto":"PIX","motivo":"Transação","submotivo":"Erro"},"transferência não efetuada - pix | |":{"produto":"PIX","motivo":"Transação","submotivo":"Erro"},"transferência não recebida - pix |  | ":{"produto":"PIX","motivo":"Transação","submotivo":"Valor Não Recebido"},"transferência não recebida - pix | |":{"produto":"PIX","motivo":"Transação","submotivo":"Valor Não Recebido"},"reclamação | pagemanapay | pagamento invertido":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Invertido"},"reclamação | pagemanapay | boleto não registrado – febraban":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Boleto não registrado – Febraban"},"reclamação | seguro | pgto seguro fatura protegida":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Orientações Gerais"},"solicitação | seguros pj | cancelamento seguro empresarial":{"produto":"Seguros PJ","motivo":"Seguro Empresarial","submotivo":"Cancelamento"},"solicitação | cartão de crédito pj | alteração de cpf do beneficiário livelo":{"produto":"Thundera","motivo":"Programa de Pontos Livelo","submotivo":"Alteração Beneficiário"},"informação | portal lojista | dúvidas":{"produto":"Portal Lojista","motivo":"Orientações Gerais","submotivo":"-"},"informação | seguro pj | pagamento seguro empresarial":{"produto":"Seguros PJ","motivo":"Seguro Empresarial","submotivo":"Orientações Gerais"},"solicitação | cadastro | abertura de conta":{"produto":"Conta PJ","motivo":"Abertura de Conta","submotivo":"-"},"informação | seguro | adesão fatura protegida":{"produto":"Seguros","motivo":"Fatura Protegida","submotivo":"Aquisição e Condições"},"solicitação | auto serviço:: pagemanapay | ":{"produto":"Pag Emana Pay (PEP)","motivo":"Auto Serviço","submotivo":"Orientações Gerais"},"solicitação | auto serviço:: pagemanapay |":{"produto":"Pag Emana Pay (PEP)","motivo":"Auto Serviço","submotivo":"Orientações Gerais"},"solicitação | auto serviço:: pagemanapay | -":{"produto":"Pag Emana Pay (PEP)","motivo":"Auto Serviço","submotivo":"Orientações Gerais"},"informação | conta | dúvidas pag emana pay":{"produto":"Pag Emana Pay (PEP)","motivo":"Orientações Gerais","submotivo":"Dúvidas Gerais"},"informação | pagemanapay | dúvidas sobre negativação":{"produto":"Pag Emana Pay (PEP)","motivo":"Cobrança / Negativação","submotivo":"Dúvidas sobre Negativação"},"informação | pagemanapay | antecipação - passo a passo app":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"},"informação | pagemanapay | antecipação - regras e funcionamento":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"},"reclamação | pagemanapay | problemas com antecipação de boleto com juros":{"produto":"Pag Emana Pay (PEP)","motivo":"Pagamento do Boleto","submotivo":"Pagamento Antecipado"}};

const DIAG_STORAGE_KEYS = {
    VOLUME: 'emana_diag_volume',
    TICKETS: 'emana_diag_tickets',
    DEPARA_CUSTOM: 'emana_diag_depara_custom',
    IMPORTS: 'emana_diag_importacoes'
};

const DIAG_CANAIS = {
    LIGACOES: { key: 'LIGACOES', name: 'Central (Ligações)', icon: 'fa-phone', color: '#eb5c27', tipoDePara: 'CENTRAL' },
    CHAT: { key: 'CHAT', name: 'IA - Chat', icon: 'fa-comments', color: '#10b981', tipoDePara: 'IA' },
    WHATSAPP: { key: 'WHATSAPP', name: 'IA - WhatsApp', icon: 'fa-whatsapp', color: '#25d366', tipoDePara: 'IA' },
    URA: { key: 'URA', name: 'IA - URA', icon: 'fa-robot', color: '#6366f1', tipoDePara: 'IA' }
};

const DIAG_SLA_TARGET_PCT = 96.10; // Meta de SLA de Efetividade: 96,10% em até 7 dias corridos

// Normalizador canônico de produto: garante que PEP, PagEmanaPay e Pag Emana Pay sejam sempre o mesmo produto
function normalizeDiagProduct(prod) {
    const p = String(prod || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!p) return p;
    if (/^(pep|pagemanapay|pag\s*emana\s*pay(\s*\(pep\))?|pagpay)$/i.test(p)) {
        return 'Pag Emana Pay (PEP)';
    }
    return p;
}

function normalizeDiagVolumeList(rawList) {
    if (!Array.isArray(rawList)) return [];
    const consolidated = {};
    for (const item of rawList) {
        if (!item) continue;
        let prod = normalizeDiagProduct(item.produto);
        let mot = String(item.motivo || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
        let sub = String(item.submotivo || '-').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim() || '-';

        // Reclassifica registros antigos onde Auto Serviço tinha PagEmanaPay como motivo
        if (prod === 'Auto Serviço' && /pagemanapay|pag\s*emana\s*pay|\bpep\b/i.test(mot)) {
            prod = 'Pag Emana Pay (PEP)';
            mot = 'Auto Serviço';
        }
        // Reclassifica registros Não Classificados que pertencem a PEP / PagEmanaPay
        if (prod === 'Não Classificado' && (/^pep_/i.test(mot) || /pagemanapay|pag\s*emana\s*pay|\bpep\b/i.test(mot) || /pagemanapay|pag\s*emana\s*pay|\bpep\b/i.test(sub))) {
            const dp = typeof diagLookupDePara === 'function' ? diagLookupDePara(item.canal || 'WHATSAPP', mot, '', sub) : null;
            if (dp && !dp.unmapped && dp.produto !== 'Não se Aplica') {
                prod = normalizeDiagProduct(dp.produto);
                mot = dp.motivo;
                sub = dp.submotivo;
            } else {
                prod = 'Pag Emana Pay (PEP)';
            }
        }

        const key = `${item.canal}|${item.mes}|${prod}|${mot}|${sub}`;
        if (!consolidated[key]) {
            consolidated[key] = {
                ...item,
                produto: prod,
                motivo: mot,
                submotivo: sub,
                volume: Number(item.volume || 0)
            };
        } else {
            consolidated[key].volume += Number(item.volume || 0);
        }
    }
    return Object.values(consolidated);
}

// Compacta lista de tickets por chave analítica (evita QuotaExceededError no localStorage para bases com +70k linhas)
function compactDiagTicketsList(list) {
    if (!Array.isArray(list)) return [];
    const buckets = {};
    for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (!t) continue;
        const mf = t.mes_fechamento || '';
        const ma = t.mes_abertura || mf;
        const da = t.data_abertura || '';
        const df = t.data_fechamento || '';
        const grp = String(t.grupo_ticket || t.grupo || 'Central Emana PAY').trim();
        const dp = Boolean(t.dentro_prazo);
        const q = Number(t.qtd || 1);
        const key = `${mf}|${ma}|${da}|${df}|${grp}|${dp ? 1 : 0}`;
        if (!buckets[key]) {
            buckets[key] = {
                mes_fechamento: mf,
                mes_abertura: ma,
                data_abertura: da,
                data_fechamento: df || null,
                grupo_ticket: grp,
                dentro_prazo: dp,
                qtd: q
            };
        } else {
            buckets[key].qtd += q;
        }
    }
    return Object.values(buckets);
}

function countDiagTickets(arr, predicate) {
    if (!Array.isArray(arr)) return 0;
    let total = 0;
    for (let i = 0; i < arr.length; i++) {
        const t = arr[i];
        if (!predicate || predicate(t)) total += Number(t.qtd || 1);
    }
    return total;
}

const SEED_DIAG_TICKETS_2026_08 = [{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-01","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":263},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-01","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":744},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-01","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":51},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-01","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":37},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":13},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-01","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-04","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-03","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-07","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Em espera Dock Prevenção","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-04","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-03","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-01","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-06","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-14","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-05","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-04","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-02","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":735},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-02","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":75},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-02","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-05","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":"2026-08-02","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-06","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-01","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-02","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-04","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-03","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-04","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-03","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1171},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-03","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":580},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-11","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-02","data_fechamento":"2026-08-03","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1622},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":874},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":16},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":173},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":64},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":76},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-06","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":13},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-08","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-06","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-06","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N3 – Gsurf","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-05","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":23},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-10","grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-03","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-11","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-05","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-05","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-07","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":null,"grupo_ticket":"N3 - Cartão de Crédito PJ – Time técnico","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-05","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":"2026-08-04","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":17},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":168},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-03","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":137},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-14","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":121},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-13","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":27},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-06","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N3 – Cielo|Rede","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-06","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-11","grupo_ticket":"Subadquirência","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":17},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 – Gsurf","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Aplicativo","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 Adquirência Exceção","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-07","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-06","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-10","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-10","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-06","grupo_ticket":"N3 – Atendimento PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-04","grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-07","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-05","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-06","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-13","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-28","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1448},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":782},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-04","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1315},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":139},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":130},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":137},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":24},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-07","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":54},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-07","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":null,"grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":20},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-07","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":16},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N3 – Cielo|Rede","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-07","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-13","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-07","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-09-01","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-10","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-08","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-12","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-07","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-12","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-11","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-12","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-05","grupo_ticket":"N3 Adquirência Exceção","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-10","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-12","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":804},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":100},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-10","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":26},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":"2026-08-06","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-05","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":31},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-13","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":59},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-11","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-12","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-11","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-08","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1207},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":626},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-24","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Suporte Jurídico Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-26","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-10","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-10","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":null,"grupo_ticket":"N3 - APP Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-11","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-08","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-24","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-10","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-09-01","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-13","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-06","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-17","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-08","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":124},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-06","data_fechamento":"2026-08-07","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":31},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-08","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":777},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":13},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":99},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Em espera Dock Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":23},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":null,"grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-09","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Suporte Jurídico Prevenção","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-13","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":null,"grupo_ticket":"N3 - Aplicativo","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-08","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-12","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-08","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":309},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-08","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-13","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-07","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":"2026-08-08","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-11","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-08","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":49},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-10","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-07","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-09","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":578},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-08","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":68},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-14","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-08","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":22},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-10","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-13","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-10","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-08","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-11","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":null,"grupo_ticket":"Suporte","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":null,"grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-09","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":87},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-08","data_fechamento":"2026-08-09","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-11","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":null,"grupo_ticket":"N3 - APP Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-13","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-09","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-14","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-10","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1223},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":781},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-13","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-10","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-09","data_fechamento":"2026-08-10","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":57},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":180},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":85},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":27},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":null,"grupo_ticket":"N3 - Logística","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-12","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":null,"grupo_ticket":"N3 - APP Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-12","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":18},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":null,"grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":null,"grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-18","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-09-01","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1565},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":186},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1007},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-12","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":34},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-29","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":87},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":21},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":null,"grupo_ticket":"N3 - Cartão de Crédito PJ – Time técnico","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-10","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-14","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-13","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-12","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-10","data_fechamento":"2026-08-17","grupo_ticket":"Subadquirência","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":118},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-17","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-13","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-13","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-14","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-17","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-13","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-13","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-13","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-19","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":null,"grupo_ticket":"N3 Adquirencia Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-09-03","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-18","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-18","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-13","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-26","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-11","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-14","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1637},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-14","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":717},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":153},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":25},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":122},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":22},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Bloqueio Chargeback","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-11","data_fechamento":"2026-08-14","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":164},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":52},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":null,"grupo_ticket":"N3 - Mandala – Time técnico","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-26","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-27","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":null,"grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-18","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-17","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-09-02","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-18","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-17","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1461},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":745},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-12","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-13","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":26},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":70},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":155},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Bloqueio Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-12","data_fechamento":"2026-08-14","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-17","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":17},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-20","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":22},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 Prevenção Cadastral","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-17","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-20","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1313},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":159},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1028},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":17},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-19","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-13","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-21","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-15","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-18","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-17","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-17","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":222},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":"2026-08-14","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-13","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-17","grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-17","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":13},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-17","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":25},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":36},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 – BKO Suporte Operacional","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-28","grupo_ticket":"N3 APP Emana Pay Benefícios","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":null,"grupo_ticket":"N3 - Financeiro SCD","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-17","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-16","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":null,"grupo_ticket":"N3 - Cartão de Crédito PJ – Time técnico","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-16","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-14","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-15","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-17","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-17","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-19","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-17","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":938},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-18","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":681},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-15","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-18","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":60},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":"2026-08-31","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-14","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-16","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":749},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":45},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-17","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-18","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-15","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-19","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-17","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-16","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":397},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-16","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-17","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-16","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-15","data_fechamento":"2026-08-16","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1235},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-16","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1311},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-16","data_fechamento":"2026-08-18","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":66},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":181},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":85},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":21},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-20","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":21},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-21","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-19","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-20","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-19","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N3 Adquirência Exceção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-17","grupo_ticket":"N3 - Bloqueio Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-21","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":17},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1368},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1401},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-27","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-19","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":32},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-18","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-09-03","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":152},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":"2026-08-19","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":101},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-17","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1445},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":39},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-26","grupo_ticket":"Subadquirência","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":21},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-24","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":null,"grupo_ticket":"N3 - Crédito","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-21","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-20","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-25","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-20","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":null,"grupo_ticket":"N3 Suporte Pay Argentina","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-24","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-09-02","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-26","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Suporte Jurídico Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-26","grupo_ticket":"N3 - Financeiro SCD","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-28","grupo_ticket":"N3 Adquirencia Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":null,"grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-18","grupo_ticket":"N3 - Bloqueio Chargeback","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-20","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-26","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-20","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-21","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-20","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1171},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":"2026-08-19","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":25},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":144},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-18","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":84},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":24},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":26},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-21","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-24","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-09-02","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1531},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1411},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-21","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-21","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-19","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-24","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-21","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-25","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-21","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N3 - Suporte Jurídico Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":156},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-21","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-19","data_fechamento":"2026-08-20","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":21},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":42},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-24","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":105},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":30},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":23},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-25","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-24","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":null,"grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-09-02","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-25","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-31","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-24","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-25","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-22","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-20","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-21","grupo_ticket":"N3 - Suporte Jurídico Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1213},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1190},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":104},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":148},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-20","data_fechamento":"2026-08-24","grupo_ticket":"N3- CHBK QUITADO – RETIRAR BLOQUEIO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-22","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":877},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":28},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":null,"grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":17},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":25},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-09-03","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":null,"grupo_ticket":"N3 - APP Argentina","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-22","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-26","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-25","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-27","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-21","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-25","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-25","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-26","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-09-01","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-25","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-27","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Intercâmbio Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-25","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":null,"grupo_ticket":"N3 - Aplicativo","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-22","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":715},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-22","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-21","data_fechamento":"2026-08-24","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-22","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":72},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-22","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":39},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-23","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":708},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-23","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":381},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-24","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-22","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-24","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-22","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-24","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-25","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-24","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-22","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-22","data_fechamento":"2026-08-23","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-24","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-23","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-25","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1251},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1358},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":25},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-25","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":"2026-08-24","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-23","data_fechamento":null,"grupo_ticket":"N3 - Aplicativo","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":170},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":34},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":115},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1415},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1380},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":null,"grupo_ticket":"N3 – Gsurf","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":null,"grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N3 Adquirencia Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-26","grupo_ticket":"N3 BKO Multibenefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-26","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Em espera Dock Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-09-03","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-27","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-24","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-26","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-26","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-28","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":170},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":125},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":"2026-08-25","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-28","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-24","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1372},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1321},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":24},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":47},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-31","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":23},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 APP Emana Pay Benefícios","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 - Financeiro SCD","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-09-01","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-29","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-09-01","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N3 - Bloqueio Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-25","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 Suporte Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N3 -BKO Cadastro Positivo","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-28","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-27","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":"2026-08-26","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":139},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":147},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-25","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1335},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1095},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":20},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":23},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":30},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":20},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":34},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-03","grupo_ticket":"Subadquirência","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-29","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-31","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":null,"grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-03","grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-02","grupo_ticket":"Subadquirência","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":null,"grupo_ticket":"N3 Suporte Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-01","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-26","grupo_ticket":"N3 APP Emana Pay Benefícios","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-28","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-31","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-31","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-31","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-08-27","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":187},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":"2026-09-02","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":43},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":141},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-26","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":27},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":17},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-29","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":null,"grupo_ticket":"N3 - Mandala – Time técnico","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-29","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-31","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":null,"grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-09-01","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Bloqueio Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-27","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-09-01","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N3 -BKO Cadastro Positivo","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-09-03","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-31","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-31","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-09-01","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":null,"grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1217},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1107},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":145},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-29","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":"2026-08-28","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":115},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-27","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":18},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":14},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":19},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":22},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":24},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":8},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-29","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":22},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-09-03","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N3 APP Emana Pay Benefícios","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-09-01","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 - Logística","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N3 - Suporte Jurídico Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-09-01","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-28","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-29","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":913},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-29","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":42},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-31","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N3 - Em espera Dock Prevenção","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-29","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":756},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-29","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":162},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-09-01","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-28","data_fechamento":"2026-08-31","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-08-30","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":422},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-08-30","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":741},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":35},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-29","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":15},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-09-01","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-31","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-29","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-09-01","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-31","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":null,"grupo_ticket":"N3 - Aplicativo","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-29","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-08-31","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":13},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-30","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-29","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-08-30","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-08-30","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-30","data_fechamento":"2026-08-31","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":1456},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1602},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":145},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":12},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":102},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":173},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":8},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":20},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 - Crédito","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":false,"qtd":4},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-03","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 - BKO CARTÃO DE CRÉDITO PF","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N1 Emana Pay Seguros","dentro_prazo":true,"qtd":23},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"Emana PAY Ouvidoria","dentro_prazo":true,"qtd":9},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-03","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N3 -  Alertas Parceiros","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":11},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N1 Emana Pay Benefícios","dentro_prazo":true,"qtd":7},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N1 – Atendimento EMANA PAY PJ","dentro_prazo":true,"qtd":16},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"Suporte","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 Suporte Cobrança","dentro_prazo":false,"qtd":8},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 - BKO cartão de crédito PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":2},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Prevenção de Fraude","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 BKO Seguros","dentro_prazo":false,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N1 Natura Pay Argentina","dentro_prazo":true,"qtd":18},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N3 BKO Seguros","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":10},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Adquirência PJ","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-02","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 - Aplicativo","dentro_prazo":false,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-03","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-02","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":3},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 – Gsurf","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":6},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"N3 - Atencion Pay Argentina","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-03","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-03","grupo_ticket":"N2 – Atendimento Emana PAY BKO PJ","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Críticos Prevenção","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 - APP Argentina","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N3 – BKO Pag Emana Pay","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":null,"grupo_ticket":"N3 - Logística","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"Central Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-03","grupo_ticket":"N3 Casos Críticos FV","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-08-31","grupo_ticket":"Subadquirência","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":5},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":"2026-09-01","grupo_ticket":"N3 - Crédito","dentro_prazo":true,"qtd":226},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY Cartão de Crédito","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":"2026-09-01","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":140},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-02","grupo_ticket":"N2 Natura Pay Argentina BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-08-31","data_fechamento":"2026-09-01","grupo_ticket":"Acionamento consultor - Chargeback","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":null,"grupo_ticket":"N3 - Aplicativo","dentro_prazo":false,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":"2026-09-02","grupo_ticket":"N2 - Atendimento Emana PAY BKO","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-08","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":null,"grupo_ticket":"Central Emana PAY","dentro_prazo":false,"qtd":2},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":"2026-09-02","grupo_ticket":"N1 - Atendimento Emana PAY","dentro_prazo":true,"qtd":1},{"mes_fechamento":"2026-09","mes_abertura":"2026-08","data_abertura":"2026-09-01","data_fechamento":"2026-09-02","grupo_ticket":"N3 - Reclame Aqui","dentro_prazo":true,"qtd":1}];

const DiagStorage = {
    getVolume() {
        try {
            const raw = JSON.parse(localStorage.getItem(DIAG_STORAGE_KEYS.VOLUME) || '[]');
            return normalizeDiagVolumeList(raw);
        } catch (e) {
            console.error('[DiagStorage] Erro ao ler volumes:', e);
            return [];
        }
    },
    saveVolume(list) {
        try {
            const normalized = normalizeDiagVolumeList(list);
            localStorage.setItem(DIAG_STORAGE_KEYS.VOLUME, JSON.stringify(normalized));
            this.syncSupabaseVolume(normalized);
        } catch (e) {
            console.error('[DiagStorage] Erro ao salvar volumes:', e);
        }
    },
    getTickets() {
        try {
            let list = JSON.parse(localStorage.getItem(DIAG_STORAGE_KEYS.TICKETS) || '[]');
            if ((!Array.isArray(list) || list.length === 0) && typeof SEED_DIAG_TICKETS_2026_08 !== 'undefined' && Array.isArray(SEED_DIAG_TICKETS_2026_08)) {
                const imports = this.getImportacoes();
                const hasLigacoes = imports.some(imp => imp.canal === 'LIGACOES' && (imp.status === 'ATIVA' || !imp.status));
                const hasLigacoesVol = this.getVolume().some(v => v.canal === 'LIGACOES');
                if (hasLigacoes || hasLigacoesVol) {
                    list = SEED_DIAG_TICKETS_2026_08;
                    try {
                        localStorage.setItem(DIAG_STORAGE_KEYS.TICKETS, JSON.stringify(list));
                    } catch (err) {}
                }
            }
            return list;
        } catch (e) {
            console.error('[DiagStorage] Erro ao ler tickets:', e);
            return [];
        }
    },
    saveTickets(list) {
        try {
            const compacted = compactDiagTicketsList(list);
            localStorage.setItem(DIAG_STORAGE_KEYS.TICKETS, JSON.stringify(compacted));
            this.syncSupabaseTickets(compacted);
        } catch (e) {
            console.error('[DiagStorage] Erro ao salvar tickets:', e);
        }
    },
    getCustomDePara() {
        try {
            return JSON.parse(localStorage.getItem(DIAG_STORAGE_KEYS.DEPARA_CUSTOM) || '[]');
        } catch (e) {
            return [];
        }
    },
    saveCustomDePara(rule) {
        const list = this.getCustomDePara();
        const existingIdx = list.findIndex(r => r.tipo === rule.tipo && r.chave_origem === rule.chave_origem);
        if (existingIdx >= 0) {
            list[existingIdx] = rule;
        } else {
            list.push(rule);
        }
        localStorage.setItem(DIAG_STORAGE_KEYS.DEPARA_CUSTOM, JSON.stringify(list));
    },
    getImportacoes() {
        try {
            return JSON.parse(localStorage.getItem(DIAG_STORAGE_KEYS.IMPORTS) || '[]');
        } catch (e) {
            return [];
        }
    },
    getCargaAtiva(canal, mes) {
        if (!mes) return null;
        const list = this.getImportacoes();
        return list.find(imp => imp.canal === canal && imp.mes_ref === mes && (imp.status === 'ATIVA' || !imp.status)) || null;
    },
    isMesCarregado(canal, mes) {
        if (!mes) return false;
        const ativa = this.getCargaAtiva(canal, mes);
        if (ativa) return true;
        const vols = this.getVolume();
        return vols.some(v => v.canal === canal && v.mes === mes);
    },
    listarCargas(filtros = {}) {
        let list = this.getImportacoes().filter(imp => (imp.status === 'ATIVA' || !imp.status));
        if (filtros.canal && filtros.canal !== 'TODOS') {
            list = list.filter(imp => imp.canal === filtros.canal);
        }
        if (filtros.busca) {
            const q = filtros.busca.toLowerCase().trim();
            list = list.filter(imp =>
                (imp.nome_arquivo || '').toLowerCase().includes(q) ||
                (imp.usuario_nome || '').toLowerCase().includes(q) ||
                (imp.usuario_email || '').toLowerCase().includes(q) ||
                (imp.mes_ref || '').toLowerCase().includes(q)
            );
        }
        return list.sort((a, b) => new Date(b.data_importacao || b.data_hora || 0) - new Date(a.data_importacao || a.data_hora || 0));
    },
    registrarCarga(meta) {
        const list = this.getImportacoes();
        const userEmail = (typeof currentUser !== 'undefined' && currentUser && currentUser.email) ? currentUser.email : '';
        const userNome = (typeof currentUser !== 'undefined' && currentUser && currentUser.nome) ? currentUser.nome : 'Usuário';

        // Marca qualquer carga ATIVA anterior do mesmo canal e mês como EXCLUIDA
        list.forEach(imp => {
            if (imp.canal === meta.canal && imp.mes_ref === meta.mes_ref && (imp.status === 'ATIVA' || !imp.status)) {
                imp.status = 'EXCLUIDA';
                imp.excluido_por = userNome || userEmail;
                imp.excluido_em = new Date().toISOString();
            }
        });

        const novaCarga = {
            id: 'imp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
            canal: meta.canal,
            mes_ref: meta.mes_ref,
            nome_arquivo: meta.nome_arquivo || 'planilha.xlsx',
            total_linhas: Number(meta.total_linhas || 0),
            volume_total: Number(meta.volume_total || 0),
            tickets_processados: Number(meta.tickets_processados || 0),
            usuario_email: userEmail,
            usuario_nome: userNome,
            status: 'ATIVA',
            data_importacao: new Date().toISOString(),
            excluido_por: null,
            excluido_em: null
        };

        list.unshift(novaCarga);
        localStorage.setItem(DIAG_STORAGE_KEYS.IMPORTS, JSON.stringify(list));
        this.syncSupabaseImportacao(novaCarga);
        return novaCarga;
    },
    excluirCarga(canal, mes) {
        if (!verificarPermissao('ADMIN')) {
            alert('Acesso negado: Apenas Administradores podem excluir cargas mensais.');
            return false;
        }
        const userIdentifier = (typeof currentUser !== 'undefined' && currentUser ? (currentUser.nome || currentUser.email || 'Admin') : 'Admin');

        // 1. Marca status como EXCLUIDA
        const list = this.getImportacoes();
        list.forEach(imp => {
            if (imp.canal === canal && imp.mes_ref === mes && (imp.status === 'ATIVA' || !imp.status)) {
                imp.status = 'EXCLUIDA';
                imp.excluido_por = userIdentifier;
                imp.excluido_em = new Date().toISOString();
            }
        });
        localStorage.setItem(DIAG_STORAGE_KEYS.IMPORTS, JSON.stringify(list));

        // 2. Remove volumetria correspondente
        const volumes = this.getVolume().filter(v => !(v.canal === canal && v.mes === mes));
        this.saveVolume(volumes);

        // 3. Se for Ligações, remove tickets apurados daquele mês
        if (canal === 'LIGACOES') {
            const tickets = this.getTickets().filter(t => t.mes_fechamento !== mes);
            this.saveTickets(tickets);
        }

        // 4. Sincroniza exclusão no Supabase
        this.syncSupabaseExclusaoCarga(canal, mes);

        // 5. Atualiza interface
        if (typeof updateUploadCardsStatus === 'function') updateUploadCardsStatus();
        if (typeof renderCargasRealizadasTable === 'function') renderCargasRealizadasTable();
        if (typeof renderCoverageMatrix === 'function') renderCoverageMatrix();
        if (typeof renderDeParaCounts === 'function') renderDeParaCounts();
        const diagDashboardView = document.getElementById('view-diag-dashboard');
        if (diagDashboardView && diagDashboardView.style.display !== 'none' && typeof renderDiagDashboardView === 'function') {
            renderDiagDashboardView();
        }

        return true;
    },
    excluirDadosMes(mes, canal = 'TODOS') {
        if (!verificarPermissao('ADMIN')) {
            alert('Acesso negado: Apenas Administradores podem excluir dados.');
            return false;
        }
        const userIdentifier = (typeof currentUser !== 'undefined' && currentUser ? (currentUser.nome || currentUser.email || 'Admin') : 'Admin');

        // 1. Marca cargas como excluídas
        const list = this.getImportacoes();
        list.forEach(imp => {
            if (imp.mes_ref === mes && (canal === 'TODOS' || imp.canal === canal) && (imp.status === 'ATIVA' || !imp.status)) {
                imp.status = 'EXCLUIDA';
                imp.excluido_por = userIdentifier;
                imp.excluido_em = new Date().toISOString();
            }
        });
        localStorage.setItem(DIAG_STORAGE_KEYS.IMPORTS, JSON.stringify(list));

        // 2. Remove volumes
        const volumes = this.getVolume().filter(v => {
            if (v.mes !== mes) return true;
            if (canal === 'TODOS') return false;
            return v.canal !== canal;
        });
        this.saveVolume(volumes);

        // 3. Remove tickets se Ligações ou Todos
        if (canal === 'TODOS' || canal === 'LIGACOES') {
            const tickets = this.getTickets().filter(t => t.mes_fechamento !== mes);
            this.saveTickets(tickets);
        }

        // 4. Sincroniza exclusão no Supabase
        this.syncSupabaseExclusaoMes(mes, canal);

        // 5. Atualiza telas
        if (typeof updateUploadCardsStatus === 'function') updateUploadCardsStatus();
        if (typeof renderCargasRealizadasTable === 'function') renderCargasRealizadasTable();
        if (typeof renderCoverageMatrix === 'function') renderCoverageMatrix();
        if (typeof renderDeParaCounts === 'function') renderDeParaCounts();
        const diagDashboardView = document.getElementById('view-diag-dashboard');
        if (diagDashboardView && diagDashboardView.style.display !== 'none' && typeof renderDiagDashboardView === 'function') {
            renderDiagDashboardView();
        }

        return true;
    },
    excluirBaseCompleta() {
        if (!verificarPermissao('ADMIN')) {
            alert('Acesso negado: Apenas Administradores podem zerar a base.');
            return false;
        }
        const userIdentifier = (typeof currentUser !== 'undefined' && currentUser ? (currentUser.nome || currentUser.email || 'Admin') : 'Admin');

        // Marca todas as cargas como EXCLUIDA
        const list = this.getImportacoes();
        list.forEach(imp => {
            if (imp.status === 'ATIVA' || !imp.status) {
                imp.status = 'EXCLUIDA';
                imp.excluido_por = userIdentifier;
                imp.excluido_em = new Date().toISOString();
            }
        });
        localStorage.setItem(DIAG_STORAGE_KEYS.IMPORTS, JSON.stringify(list));

        // Zera volumes e tickets
        this.saveVolume([]);
        this.saveTickets([]);

        // Sincroniza exclusão total no Supabase
        this.syncSupabaseExclusaoTotal();

        // Atualiza telas
        if (typeof updateUploadCardsStatus === 'function') updateUploadCardsStatus();
        if (typeof renderCargasRealizadasTable === 'function') renderCargasRealizadasTable();
        if (typeof renderCoverageMatrix === 'function') renderCoverageMatrix();
        if (typeof renderDeParaCounts === 'function') renderDeParaCounts();
        const diagDashboardView = document.getElementById('view-diag-dashboard');
        if (diagDashboardView && diagDashboardView.style.display !== 'none' && typeof renderDiagDashboardView === 'function') {
            renderDiagDashboardView();
        }

        return true;
    },
    async syncSupabaseVolume(volumeList) {
        if (!supabase) return;
        try {
            // Sincronização em lotes de 100 registros
            if (Array.isArray(volumeList) && volumeList.length > 0) {
                const rows = volumeList.map(v => ({
                    env: 'hml',
                    mes_ref: v.mes,
                    canal: v.canal,
                    norm_produto: v.produto || 'Não Especificado',
                    norm_motivo: v.motivo || 'Não Especificado',
                    norm_submotivo: v.submotivo || '-',
                    volume: Number(v.volume || 1),
                    updated_at: new Date().toISOString()
                }));
                for (let i = 0; i < rows.length; i += 100) {
                    await supabase.from('diag_volume').upsert(rows.slice(i, i + 100), { onConflict: 'env,mes_ref,canal,orig_produto,orig_motivo,orig_submotivo' });
                }
            }
        } catch (e) {
            console.warn('[DiagStorage] Fallback ativo para volumes no localStorage:', e);
        }
    },
    async syncSupabaseTickets(ticketsList) {
        if (!supabase) return;
        try {
            if (Array.isArray(ticketsList) && ticketsList.length > 0) {
                const rows = ticketsList.slice(0, 1000).map(t => ({
                    env: 'hml',
                    ticket_id: String(t.id_ticket || Math.random()),
                    mes_fechamento: t.mes_fechamento,
                    mes_abertura: t.mes_abertura || t.mes_fechamento,
                    data_abertura: new Date().toISOString(),
                    status: t.status || 'Fechado',
                    grupo: t.grupo_ticket || 'Geral',
                    dias_corridos: Number(t.dias_corridos || 0),
                    dentro_prazo: Boolean(t.dentro_prazo),
                    updated_at: new Date().toISOString()
                }));
                for (let i = 0; i < rows.length; i += 100) {
                    await supabase.from('diag_tickets').upsert(rows.slice(i, i + 100), { onConflict: 'env,ticket_id' });
                }
            }
        } catch (e) {
            console.warn('[DiagStorage] Fallback ativo para tickets no localStorage:', e);
        }
    },
    async syncSupabaseImportacao(imp) {
        if (!supabase) return;
        try {
            await supabase.from('diag_importacoes').upsert({
                env: 'hml',
                mes_ref: imp.mes_ref,
                canal: imp.canal,
                nome_arquivo: imp.nome_arquivo,
                total_linhas: imp.total_linhas,
                volume_total: imp.volume_total,
                tickets_processados: imp.tickets_processados,
                usuario_email: imp.usuario_email,
                usuario_nome: imp.usuario_nome,
                status: imp.status || 'ATIVA',
                excluido_por: imp.excluido_por,
                excluido_em: imp.excluido_em,
                data_importacao: imp.data_importacao || new Date().toISOString()
            }, { onConflict: 'env,mes_ref,canal' });
        } catch (e) {
            console.warn('[DiagStorage] Falha ao registrar carga no Supabase (fallback ativo):', e);
        }
    },
    async syncSupabaseExclusaoCarga(canal, mes) {
        if (!supabase) return;
        try {
            const userIdentifier = (typeof currentUser !== 'undefined' && currentUser ? (currentUser.nome || currentUser.email) : 'Admin');
            await supabase.from('diag_importacoes')
                .update({ status: 'EXCLUIDA', excluido_por: userIdentifier, excluido_em: new Date().toISOString() })
                .eq('env', 'hml').eq('canal', canal).eq('mes_ref', mes);

            await supabase.from('diag_volume')
                .delete().eq('env', 'hml').eq('canal', canal).eq('mes_ref', mes);

            if (canal === 'LIGACOES') {
                await supabase.from('diag_tickets')
                    .delete().eq('env', 'hml').eq('mes_fechamento', mes);
            }

            await supabase.from('diag_audit_log').insert({
                env: 'hml',
                acao: 'EXCLUSAO_CARGA',
                canal,
                mes_ref: mes,
                detalhes: 'Carga excluída por ' + userIdentifier,
                usuario_email: (currentUser && currentUser.email) || '',
                usuario_nome: (currentUser && currentUser.nome) || ''
            });
        } catch (e) {
            console.warn('[DiagStorage] Falha ao sincronizar exclusão de carga no Supabase:', e);
        }
    },
    async syncSupabaseExclusaoMes(mes, canal) {
        if (!supabase) return;
        try {
            const userIdentifier = (typeof currentUser !== 'undefined' && currentUser ? (currentUser.nome || currentUser.email) : 'Admin');
            let qImp = supabase.from('diag_importacoes').update({ status: 'EXCLUIDA', excluido_por: userIdentifier, excluido_em: new Date().toISOString() }).eq('env', 'hml').eq('mes_ref', mes);
            if (canal !== 'TODOS') qImp = qImp.eq('canal', canal);
            await qImp;

            let qVol = supabase.from('diag_volume').delete().eq('env', 'hml').eq('mes_ref', mes);
            if (canal !== 'TODOS') qVol = qVol.eq('canal', canal);
            await qVol;

            if (canal === 'TODOS' || canal === 'LIGACOES') {
                await supabase.from('diag_tickets').delete().eq('env', 'hml').eq('mes_fechamento', mes);
            }

            await supabase.from('diag_audit_log').insert({
                env: 'hml',
                acao: 'EXCLUSAO_MES',
                canal,
                mes_ref: mes,
                detalhes: 'Mês ' + mes + ' (Canal: ' + canal + ') excluído por ' + userIdentifier,
                usuario_email: (currentUser && currentUser.email) || '',
                usuario_nome: (currentUser && currentUser.nome) || ''
            });
        } catch (e) {
            console.warn('[DiagStorage] Falha ao sincronizar exclusão de mês no Supabase:', e);
        }
    },
    async syncSupabaseExclusaoTotal() {
        if (!supabase) return;
        try {
            const userIdentifier = (typeof currentUser !== 'undefined' && currentUser ? (currentUser.nome || currentUser.email) : 'Admin');
            await supabase.from('diag_importacoes').update({ status: 'EXCLUIDA', excluido_por: userIdentifier, excluido_em: new Date().toISOString() }).eq('env', 'hml');
            await supabase.from('diag_volume').delete().eq('env', 'hml');
            await supabase.from('diag_tickets').delete().eq('env', 'hml');

            await supabase.from('diag_audit_log').insert({
                env: 'hml',
                acao: 'EXCLUSAO_BASE_COMPLETA',
                detalhes: 'Base de Diagnóstico zerada por ' + userIdentifier,
                usuario_email: (currentUser && currentUser.email) || '',
                usuario_nome: (currentUser && currentUser.nome) || ''
            });
        } catch (e) {
            console.warn('[DiagStorage] Falha ao sincronizar exclusão total no Supabase:', e);
        }
    },
    async loadFromSupabase() {
        if (!supabase) return;
        try {
            const { data: impData, error: impErr } = await supabase.from('diag_importacoes').select('*').eq('env', 'hml');
            if (!impErr && Array.isArray(impData) && impData.length > 0) {
                localStorage.setItem(DIAG_STORAGE_KEYS.IMPORTS, JSON.stringify(impData));
            }

            const { data: volData, error: volErr } = await supabase.from('diag_volume').select('*').eq('env', 'hml');
            if (!volErr && Array.isArray(volData) && volData.length > 0) {
                const mappedVols = volData.map(v => ({
                    id: 'vol_' + (v.id || Math.random().toString(36).substring(2, 9)),
                    canal: v.canal,
                    mes: v.mes_ref,
                    produto: v.norm_produto,
                    motivo: v.norm_motivo,
                    submotivo: v.norm_submotivo,
                    volume: v.volume
                }));
                localStorage.setItem(DIAG_STORAGE_KEYS.VOLUME, JSON.stringify(mappedVols));
            }

            const { data: tickData, error: tickErr } = await supabase.from('diag_tickets').select('*').eq('env', 'hml').limit(5000);
            if (!tickErr && Array.isArray(tickData) && tickData.length > 0) {
                const mappedTicks = tickData.map(t => ({
                    id_ticket: t.ticket_id,
                    mes_fechamento: t.mes_fechamento,
                    mes_abertura: t.mes_abertura,
                    grupo_ticket: t.grupo,
                    status: t.status,
                    dias_corridos: Number(t.dias_corridos || 0),
                    dentro_prazo: Boolean(t.dentro_prazo)
                }));
                localStorage.setItem(DIAG_STORAGE_KEYS.TICKETS, JSON.stringify(mappedTicks));
            }
        } catch (e) {
            console.warn('[DiagStorage] Falha ao ler dados do Supabase:', e);
        }
    }
};

// MOTOR DE-PARA (NORMALIZAÇÃO)
function diagLookupDePara(canalKey, rawMotivo, rawTipo, rawSub) {
    const canalDef = DIAG_CANAIS[canalKey] || { tipoDePara: 'IA' };
    const customRules = DiagStorage.getCustomDePara();

    if (canalDef.tipoDePara === 'IA') {
        const cleanMotivo = String(rawMotivo || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
        const upperMotivo = cleanMotivo.toUpperCase();

        // 1. Regra customizada
        const custom = customRules.find(r => r.tipo === 'IA' && (r.chave_origem === cleanMotivo || r.chave_origem === upperMotivo));
        if (custom) {
            return { produto: normalizeDiagProduct(custom.dest_produto), motivo: custom.dest_motivo, submotivo: custom.dest_submotivo, unmapped: false };
        }

        // 2. Base de sementes IA (chave exata)
        if (SEED_DEPARA_IA[upperMotivo]) {
            const hit = SEED_DEPARA_IA[upperMotivo];
            return { produto: normalizeDiagProduct(hit.produto), motivo: hit.motivo, submotivo: hit.submotivo, unmapped: false };
        }
        if (SEED_DEPARA_IA[cleanMotivo]) {
            const hit = SEED_DEPARA_IA[cleanMotivo];
            return { produto: normalizeDiagProduct(hit.produto), motivo: hit.motivo, submotivo: hit.submotivo, unmapped: false };
        }

        // 2.1. Tratamento de múltiplas tags separadas por vírgula (ex: "PEP_DETALHES_CONTRATO,PEP_DETALHES_CONTRATO")
        if (upperMotivo.includes(',')) {
            const parts = upperMotivo.split(',').map(s => s.trim()).filter(Boolean);
            for (const part of parts) {
                if (SEED_DEPARA_IA[part] && SEED_DEPARA_IA[part].produto !== 'Não se Aplica') {
                    const hit = SEED_DEPARA_IA[part];
                    return { produto: normalizeDiagProduct(hit.produto), motivo: hit.motivo, submotivo: hit.submotivo, unmapped: false };
                }
            }
        }

        // 2.2. Regra inteligente de equivalência PEP = Pag Emana Pay (PEP) para novas tags de IA
        if (upperMotivo.startsWith('PEP_') || /PAGEMANAPAY|PAG_EMANA_PAY|\bPEP\b/.test(upperMotivo)) {
            if (upperMotivo.includes('TRANSBORDO') || upperMotivo.includes('RETENCAO')) {
                return { produto: 'Não se Aplica', motivo: '-', submotivo: '-', unmapped: false };
            }
            const readableSub = cleanMotivo.replace(/^PEP_/i, '').replace(/_/g, ' ');
            return {
                produto: 'Pag Emana Pay (PEP)',
                motivo: upperMotivo.includes('ACORDO') || upperMotivo.includes('NEGOCIACAO') ? 'Acordo / Negociação' : (upperMotivo.includes('BOLETO') ? 'Boleto' : 'Orientações Gerais'),
                submotivo: readableSub || '-',
                unmapped: false
            };
        }

        // 3. Não mapeado
        return {
            produto: 'Não Classificado',
            motivo: cleanMotivo || 'Outros',
            submotivo: '-',
            unmapped: true,
            chave_origem: cleanMotivo,
            tipo: 'IA'
        };
    } else {
        // Central de Atendimento (Tabelão) - Limpeza de tabulações \t e espaços invisíveis \u00a0
        const tipoNorm = String(rawTipo || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
        const motivoNorm = String(rawMotivo || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
        const subNorm = String(rawSub || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

        const searchKey = tipoNorm + ' | ' + motivoNorm + ' | ' + subNorm;
        const searchKeyNoSub = tipoNorm + ' | ' + motivoNorm + ' |';
        const searchKeyNoSubSpace = tipoNorm + ' | ' + motivoNorm + ' | ';

        // 1. Regra customizada
        const custom = customRules.find(r => r.tipo === 'CENTRAL' && r.chave_origem.replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase() === searchKey);
        if (custom) {
            return { produto: normalizeDiagProduct(custom.dest_produto), motivo: custom.dest_motivo, submotivo: custom.dest_submotivo, unmapped: false };
        }

        // 2. Base de sementes Central (chave exata ou sem submotivo)
        const exactHit = SEED_DEPARA_CENTRAL[searchKey] || (!subNorm ? (SEED_DEPARA_CENTRAL[searchKeyNoSub] || SEED_DEPARA_CENTRAL[searchKeyNoSubSpace]) : null);
        if (exactHit) {
            return { produto: normalizeDiagProduct(exactHit.produto), motivo: exactHit.motivo, submotivo: exactHit.submotivo, unmapped: false };
        }

        // 2.1. Equivalência direta PEP = PagEmanaPay quando citado no motivo ou submotivo
        if (tipoNorm !== 'improdutiva' && (/pagemanapay|pag\s*emana\s*pay|pagpay|\bpep\b/i.test(motivoNorm) || /pagemanapay|pag\s*emana\s*pay|pagpay|\bpep\b/i.test(subNorm))) {
            const cleanSubLabel = String(rawSub || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
            return {
                produto: 'Pag Emana Pay (PEP)',
                motivo: /auto\s*servi/i.test(motivoNorm) ? 'Auto Serviço' : (cleanSubLabel || 'Orientações Gerais'),
                submotivo: cleanSubLabel || 'Orientações Gerais',
                unmapped: false
            };
        }

        // 3. Busca por tipo + motivo ignorando submotivo
        for (const [k, v] of Object.entries(SEED_DEPARA_CENTRAL)) {
            const parts = k.split(' | ').map(p => p.trim());
            if (parts[0] === tipoNorm && parts[1] === motivoNorm) {
                return { produto: normalizeDiagProduct(v.produto), motivo: v.motivo, submotivo: v.submotivo, unmapped: false };
            }
        }

        return {
            produto: 'Não Classificado',
            motivo: String(rawMotivo || 'Outros').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim(),
            submotivo: String(rawSub || '-').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim() || '-',
            unmapped: true,
            chave_origem: searchKey,
            tipo: 'CENTRAL'
        };
    }
}

// HELPERS DE PARSE DE DATA E NÚMEROS
function parseDiagDate(val) {
    if (!val) return null;
    if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
    if (typeof val === 'number') {
        // Número serial de data Excel
        const utcDays = Math.floor(val - 25569);
        const utcValue = utcDays * 86400;
        const dateInfo = new Date(utcValue * 1000);
        const fractionalDay = val - Math.floor(val) + 0.0000001;
        const totalSeconds = Math.floor(86400 * fractionalDay);
        dateInfo.setSeconds(dateInfo.getSeconds() + totalSeconds);
        return isNaN(dateInfo.getTime()) ? null : dateInfo;
    }
    const str = String(val).trim();
    if (!str) return null;

    // Formato DD/MM/YYYY ou DD/MM/YYYY HH:mm:ss
    const dmyMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (dmyMatch) {
        const day = parseInt(dmyMatch[1], 10);
        const month = parseInt(dmyMatch[2], 10) - 1;
        const year = parseInt(dmyMatch[3], 10);
        const h = dmyMatch[4] ? parseInt(dmyMatch[4], 10) : 0;
        const m = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0;
        const s = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
        return new Date(year, month, day, h, m, s);
    }

    // Formato ISO YYYY-MM-DD
    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
        return new Date(str);
    }
    return null;
}

function formatDiagYearMonth(d) {
    if (!d) return null;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

function getDiagMonthLabel(ym) {
    if (!ym) return '-';
    const [y, m] = ym.split('-');
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const idx = parseInt(m, 10) - 1;
    return (months[idx] || m) + '/' + y;
}

function getPreviousYearMonth(ym, offset) {
    if (!ym) return ym;
    const [yStr, mStr] = ym.split('-');
    let y = parseInt(yStr, 10);
    let m = parseInt(mStr, 10) - offset;
    while (m <= 0) {
        m += 12;
        y -= 1;
    }
    return `${y}-${String(m).padStart(2, '0')}`;
}

// TOGGLE SUBVIEWS & MODES
let currentDiagSubView = 'volumetria';

function switchDiagSubView(subView) {
    currentDiagSubView = subView;
    const isVol = subView === 'volumetria';

    const viewVol = document.getElementById('diag-subview-volumetria');
    const viewEfet = document.getElementById('diag-subview-efetividade');
    const btnVol = document.getElementById('btn-diag-tab-vol');
    const btnEfet = document.getElementById('btn-diag-tab-efet');

    if (viewVol) viewVol.style.display = isVol ? 'block' : 'none';
    if (viewEfet) viewEfet.style.display = isVol ? 'none' : 'block';

    if (btnVol) {
        btnVol.classList.toggle('active', isVol);
    }
    if (btnEfet) {
        btnEfet.classList.toggle('active', !isVol);
    }

    if (isVol) {
        renderDiagVolumetria();
    } else {
        renderDiagEfetividade();
    }
}

function toggleTabelaoMode() {
    const sel = document.getElementById('select-tabelao-tipo-carga');
    const wrapper = document.getElementById('wrapper-tabelao-mes');
    if (sel && wrapper) {
        wrapper.style.display = (sel.value === 'historico') ? 'none' : 'block';
    }
    updateUploadCardsStatus();
}

function onDiagMonthInputChanged(canalKey) {
    updateUploadCardsStatus();
}

// Atualiza os selos de status e habilitação dos botões dos 4 cards de upload
function updateUploadCardsStatus() {
    const isUserAdmin = verificarPermissao('ADMIN');
    const canaisKeys = ['LIGACOES', 'CHAT', 'WHATSAPP', 'URA'];

    canaisKeys.forEach(key => {
        const lowerKey = (key === 'LIGACOES') ? 'tabelao' : key.toLowerCase();
        const inputMes = document.getElementById('input-' + lowerKey + '-mes');
        const badgeEl = document.getElementById('badge-status-' + lowerKey);
        const btnUpload = document.getElementById('btn-upload-' + lowerKey);
        const labelBtn = document.getElementById('label-btn-upload-' + lowerKey);

        const selTipoCarga = (key === 'LIGACOES') ? document.getElementById('select-tabelao-tipo-carga') : null;
        const isHistorico = selTipoCarga && selTipoCarga.value === 'historico';

        if (isHistorico) {
            const has2026Data = DiagStorage.getVolume().some(v => v.canal === 'LIGACOES');
            if (badgeEl) {
                if (has2026Data) {
                    badgeEl.innerHTML = `<div class="diag-card-status-pill loaded"><i class="fa-solid fa-circle-check"></i> Base 2026 com dados carregados</div>`;
                } else {
                    badgeEl.innerHTML = `<div class="diag-card-status-pill pending"><i class="fa-solid fa-circle-dashed"></i> Nenhum histórico 2026 carregado</div>`;
                }
            }
            if (btnUpload) {
                if (has2026Data && !isUserAdmin) {
                    btnUpload.disabled = true;
                    btnUpload.style.opacity = '0.5';
                    btnUpload.style.cursor = 'not-allowed';
                    btnUpload.title = 'A base de 2026 já possui dados carregados. Solicite a um Administrador para recarregar.';
                    if (labelBtn) labelBtn.textContent = 'Carga Bloqueada (Já Carregado)';
                } else {
                    btnUpload.disabled = false;
                    btnUpload.style.opacity = '1';
                    btnUpload.style.cursor = 'pointer';
                    btnUpload.title = isUserAdmin && has2026Data ? 'Substituir carga histórica 2026' : 'Selecionar arquivo histórico 2026';
                    if (labelBtn) labelBtn.textContent = (isUserAdmin && has2026Data) ? 'Substituir Carga 2026 (ADMIN)' : 'Selecionar Excel';
                }
            }
            return;
        }

        const selectedMes = inputMes ? inputMes.value : '2026-08';
        const isLoaded = DiagStorage.isMesCarregado(key, selectedMes);
        const cargaAtiva = DiagStorage.getCargaAtiva(key, selectedMes);

        if (badgeEl) {
            if (isLoaded) {
                const resp = cargaAtiva ? (cargaAtiva.usuario_nome || cargaAtiva.usuario_email || 'Usuário') : 'Usuário';
                const dt = cargaAtiva && (cargaAtiva.data_importacao || cargaAtiva.data_hora) ? new Date(cargaAtiva.data_importacao || cargaAtiva.data_hora).toLocaleDateString('pt-BR') : '';
                badgeEl.innerHTML = `<div class="diag-card-status-pill loaded" title="Carga ativa para ${selectedMes}"><i class="fa-solid fa-circle-check"></i> Carregado em ${dt || '2026'} por ${resp}</div>`;
            } else {
                badgeEl.innerHTML = `<div class="diag-card-status-pill pending"><i class="fa-solid fa-circle-dashed"></i> Mês ${selectedMes} Pendente</div>`;
            }
        }

        if (btnUpload) {
            if (isLoaded && !isUserAdmin) {
                btnUpload.disabled = true;
                btnUpload.style.opacity = '0.5';
                btnUpload.style.cursor = 'not-allowed';
                btnUpload.title = `O mês ${selectedMes} já foi carregado para ${DIAG_CANAIS[key].name}. Apenas Administradores podem substituir.`;
                if (labelBtn) labelBtn.textContent = 'Mês Já Carregado (Bloqueado)';
            } else if (isLoaded && isUserAdmin) {
                btnUpload.disabled = false;
                btnUpload.style.opacity = '1';
                btnUpload.style.cursor = 'pointer';
                btnUpload.title = `Substituir carga ativa do mês ${selectedMes}`;
                if (labelBtn) labelBtn.textContent = 'Substituir Carga (ADMIN)';
            } else {
                btnUpload.disabled = false;
                btnUpload.style.opacity = '1';
                btnUpload.style.cursor = 'pointer';
                btnUpload.title = 'Selecionar arquivo Excel para este mês';
                if (labelBtn) labelBtn.textContent = 'Selecionar Excel';
            }
        }
    });
}

// Disparo de seleção de arquivo com validação prévia de permissões e mês bloqueado
function triggerDiagUpload(canalKey) {
    const isUserAdmin = verificarPermissao('ADMIN');
    const lowerKey = (canalKey === 'LIGACOES') ? 'tabelao' : canalKey.toLowerCase();
    const selTipoCarga = (canalKey === 'LIGACOES') ? document.getElementById('select-tabelao-tipo-carga') : null;
    const isHistorico = selTipoCarga && selTipoCarga.value === 'historico';
    const inputMes = document.getElementById('input-' + lowerKey + '-mes');
    const selectedMes = inputMes ? inputMes.value : '2026-08';

    if (!isHistorico && DiagStorage.isMesCarregado(canalKey, selectedMes)) {
        if (!isUserAdmin) {
            const carga = DiagStorage.getCargaAtiva(canalKey, selectedMes);
            const resp = carga ? (carga.usuario_nome || carga.usuario_email || 'outro usuário') : 'outro usuário';
            const dataStr = carga && (carga.data_importacao || carga.data_hora) ? new Date(carga.data_importacao || carga.data_hora).toLocaleDateString('pt-BR') : '';
            alert(`O mês ${selectedMes} já foi carregado para ${DIAG_CANAIS[canalKey].name}${dataStr ? ' em ' + dataStr : ''} por ${resp}.\n\nPara operadores normais, apenas meses pendentes são permitidos. Solicite a um Administrador a exclusão da carga atual para recarregar.`);
            return;
        } else {
            const ok = confirm(`Atenção Administrador: O mês ${selectedMes} já possui carga ativa para ${DIAG_CANAIS[canalKey].name}.\n\nDeseja selecionar uma nova planilha para SUBSTITUIR os dados existentes?`);
            if (!ok) return;
        }
    }

    const fileInput = document.getElementById('file-upload-' + lowerKey);
    if (fileInput) fileInput.click();
}

// ==========================================================================
// IMPORTAÇÃO EXCEL E PROCESSAMENTO (COM CONTROLE DE CARGA E TRAVAS RBAC)
// ==========================================================================

async function handleExcelUpload(canalKey, inputEl) {
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;

    const lowerKey = (canalKey === 'LIGACOES') ? 'tabelao' : canalKey.toLowerCase();
    const statusEl = document.getElementById('status-upload-' + lowerKey);
    if (statusEl) {
        statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processando planilha...';
        statusEl.style.color = 'var(--color-primary)';
    }

    try {
        const isUserAdmin = verificarPermissao('ADMIN');
        const selTipoCarga = (canalKey === 'LIGACOES') ? document.getElementById('select-tabelao-tipo-carga') : null;
        const isHistorico = selTipoCarga && selTipoCarga.value === 'historico';
        const inputMes = document.getElementById('input-' + lowerKey + '-mes');
        const defaultMes = inputMes?.value || '2026-08';

        // PRÉ-VALIDAÇÃO: Se for carga de mês individual já carregado e não for ADMIN, bloqueia
        if (!isHistorico && DiagStorage.isMesCarregado(canalKey, defaultMes) && !isUserAdmin) {
            const carga = DiagStorage.getCargaAtiva(canalKey, defaultMes);
            const resp = carga ? (carga.usuario_nome || carga.usuario_email || 'outro usuário') : 'outro usuário';
            throw new Error(`O mês ${defaultMes} já foi carregado para ${DIAG_CANAIS[canalKey].name} por ${resp}. Solicite a um Administrador a exclusão para recarregar.`);
        }

        const data = await file.arrayBuffer();
        if (typeof XLSX === 'undefined') {
            throw new Error('Biblioteca SheetJS (XLSX) não carregada no navegador.');
        }

        const workbook = XLSX.read(data, { type: 'array', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        // DETECÇÃO INTELIGENTE DA LINHA DE CABEÇALHO (SMART HEADER DETECTION)
        // Ignora linhas de anotações manuais, comentários ou títulos inseridos acima do cabeçalho
        const sheet2D = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        let headerRowIndex = 0;
        const KEYWORDS = [
            'faq', 'motivo', 'id', 'id_ticket', 'id_do_ticket', 'ticket', 'call_id',
            'session', 'use_case', 'usecase', 'createdat', 'created_at', 'data_abertura',
            'status', 'tipo_contato', 'sub_motivo', 'grupo_do_ticket'
        ];

        for (let r = 0; r < Math.min(sheet2D.length, 10); r++) {
            const rowVals = (sheet2D[r] || []).map(c => String(c).trim().toLowerCase());
            const matchCount = rowVals.filter(c => KEYWORDS.includes(c)).length;
            if (matchCount >= 2) {
                headerRowIndex = r;
                break;
            }
        }

        const rawRows = XLSX.utils.sheet_to_json(sheet, { range: headerRowIndex, defval: '' });

        if (!rawRows || rawRows.length === 0) {
            throw new Error('A planilha está vazia ou a primeira aba não contém linhas.');
        }

        let totalImportados = 0;
        let ticketsProcessados = 0;
        const unmappedDiscovered = [];

        if (canalKey === 'LIGACOES') {
            // TABELÃO / CENTRAL DE ATENDIMENTO
            const volumeMap = {}; // { 'YYYY-MM|produto|motivo|submotivo': qtd }
            const ticketsToSave = [];
            const mesesEncontrados = new Set();

            for (const row of rawRows) {
                const rowNorm = {};
                for (const [k, v] of Object.entries(row)) {
                    rowNorm[k.trim().toUpperCase()] = v;
                }

                const ticketId = String(rowNorm['ID_DO_TICKET'] || rowNorm['ID'] || rowNorm['NUMERO'] || Math.random()).trim();
                const tipoContato = String(rowNorm['TIPO_CONTATO'] || rowNorm['TIPO'] || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
                const motivo = String(rowNorm['MOTIVO'] || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
                const subMotivo = String(rowNorm['SUB_MOTIVO'] || rowNorm['SUBMOTIVO'] || '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
                const grupo = rowNorm['GRUPO_DO_TICKET'] || rowNorm['GRUPO'] || 'Central Emana PAY';
                const status = String(rowNorm['STATUS'] || 'Fechado').trim();

                const dtAbertura = parseDiagDate(rowNorm['DATA_ABERTURA_TICKET'] || rowNorm['DATA_ABERTURA'] || rowNorm['DATA']);
                const dtFechamento = parseDiagDate(rowNorm['DATA_FECHAMENTO_TICKET'] || rowNorm['DATA_FECHAMENTO']);

                let mesFechamento = formatDiagYearMonth(dtFechamento);
                let mesAbertura = formatDiagYearMonth(dtAbertura);

                let mesRef = isHistorico ? (mesAbertura || mesFechamento || defaultMes) : defaultMes;
                mesesEncontrados.add(mesRef);

                // 1. Apuração de SLA de Efetividade (Chamados)
                if (dtAbertura) {
                    let diffDays = 0;
                    let dentroPrazo = true;

                    if (dtFechamento) {
                        const diffMs = dtFechamento.getTime() - dtAbertura.getTime();
                        diffDays = Math.max(0, diffMs / (1000 * 60 * 60 * 24));
                        dentroPrazo = (diffDays <= 7.0);
                    } else {
                        const now = new Date();
                        const diffMs = now.getTime() - dtAbertura.getTime();
                        diffDays = Math.max(0, diffMs / (1000 * 60 * 60 * 24));
                        if (diffDays > 7.0) dentroPrazo = false;
                    }

                    const ticketMes = mesFechamento || mesAbertura || mesRef;

                    ticketsToSave.push({
                        id_ticket: ticketId,
                        mes_fechamento: ticketMes,
                        mes_abertura: mesAbertura || ticketMes,
                        data_abertura: dtAbertura ? dtAbertura.toISOString().slice(0, 10) : (mesAbertura ? mesAbertura + '-01' : null),
                        data_fechamento: dtFechamento ? dtFechamento.toISOString().slice(0, 10) : null,
                        grupo_ticket: String(grupo).trim(),
                        status: status,
                        dias_corridos: Math.round(diffDays * 10) / 10,
                        dentro_prazo: dentroPrazo
                    });
                    ticketsProcessados++;
                }

                // 2. Apuração de Volumetria (De-Para)
                if (motivo) {
                    const dePara = diagLookupDePara('LIGACOES', motivo, tipoContato, subMotivo);
                    if (dePara.unmapped) {
                        unmappedDiscovered.push({ canal: 'LIGACOES', motivo, tipo: tipoContato, sub: subMotivo });
                    }
                    if (dePara.produto !== 'Não se Aplica') {
                        const key = `${mesRef}|${dePara.produto}|${dePara.motivo}|${dePara.submotivo}`;
                        volumeMap[key] = (volumeMap[key] || 0) + 1;
                        totalImportados++;
                    }
                }
            }

            // PÓS-VALIDAÇÃO HISTÓRICA: Se algum dos meses encontrados já possui carga ativa
            if (isHistorico) {
                const mesesConflito = Array.from(mesesEncontrados).filter(m => DiagStorage.isMesCarregado('LIGACOES', m));
                if (mesesConflito.length > 0) {
                    if (!isUserAdmin) {
                        throw new Error(`Carga histórica bloqueada: os meses ${mesesConflito.join(', ')} já possuem carga ativa de Ligações. Apenas Administradores podem substituir.`);
                    } else {
                        const ok = confirm(`Atenção Administrador: O arquivo histórico contém dados dos meses ${mesesConflito.join(', ')} que já possuem carga ativa.\n\nDeseja prosseguir e substituir os dados existentes desses meses?`);
                        if (!ok) throw new Error('Operação de substituição cancelada.');
                    }
                }
            }

            // Consolidação dos volumes
            const existingVolumes = DiagStorage.getVolume().filter(v => {
                if (isHistorico) {
                    return !(v.canal === 'LIGACOES' && mesesEncontrados.has(v.mes));
                } else {
                    return !(v.canal === 'LIGACOES' && v.mes === defaultMes);
                }
            });

            for (const [key, vol] of Object.entries(volumeMap)) {
                const [mes, prod, mot, sub] = key.split('|');
                existingVolumes.push({
                    id: 'vol_' + Math.random().toString(36).substring(2, 9),
                    canal: 'LIGACOES',
                    mes,
                    produto: prod,
                    motivo: mot,
                    submotivo: sub,
                    volume: vol
                });
            }
            DiagStorage.saveVolume(existingVolumes);

            // Consolidação dos tickets
            if (ticketsToSave.length > 0) {
                const existingTickets = DiagStorage.getTickets().filter(t => {
                    if (isHistorico) {
                        return !mesesEncontrados.has(t.mes_fechamento);
                    } else {
                        return t.mes_fechamento !== defaultMes;
                    }
                });
                DiagStorage.saveTickets(existingTickets.concat(ticketsToSave));
            }

            // Registro das cargas ativas no histórico
            if (isHistorico) {
                mesesEncontrados.forEach(m => {
                    DiagStorage.registrarCarga({
                        canal: 'LIGACOES',
                        mes_ref: m,
                        total_linhas: rawRows.length,
                        volume_total: totalImportados,
                        tickets_processados: ticketsProcessados,
                        nome_arquivo: file.name
                    });
                });
            } else {
                DiagStorage.registrarCarga({
                    canal: 'LIGACOES',
                    mes_ref: defaultMes,
                    total_linhas: rawRows.length,
                    volume_total: totalImportados,
                    tickets_processados: ticketsProcessados,
                    nome_arquivo: file.name
                });
            }

        } else {
            // CANAIS DE IA (CHAT, WHATSAPP, URA)
            const volumeMap = {}; // { 'mes|produto|motivo|submotivo': qtd }
            const mesesIdentificados = new Set();

            for (const row of rawRows) {
                const rowNorm = {};
                for (const [k, v] of Object.entries(row)) {
                    rowNorm[k.trim().toLowerCase()] = v;
                }

                const motivo = rowNorm['faq'] || rowNorm['motivo'] || rowNorm['motivo_contato'] || rowNorm['use_case'] || rowNorm['usecase'] || '';
                const dt = parseDiagDate(rowNorm['createdat'] || rowNorm['created_at'] || rowNorm['time'] || rowNorm['data'] || rowNorm['updatedat']);
                const rowMes = formatDiagYearMonth(dt);
                const mesRef = rowMes || defaultMes;

                if (motivo) {
                    mesesIdentificados.add(mesRef);
                    const dePara = diagLookupDePara(canalKey, motivo, '', '');
                    if (dePara.unmapped) {
                        unmappedDiscovered.push({ canal: canalKey, motivo, tipo: '', sub: '' });
                    }
                    if (dePara.produto !== 'Não se Aplica') {
                        const key = `${mesRef}|${dePara.produto}|${dePara.motivo}|${dePara.submotivo}`;
                        volumeMap[key] = (volumeMap[key] || 0) + 1;
                        totalImportados++;
                    }
                }
            }

            // PÓS-VALIDAÇÃO: Se algum dos meses identificados no arquivo já possui carga
            const mesesConflito = Array.from(mesesIdentificados).filter(m => DiagStorage.isMesCarregado(canalKey, m));
            if (mesesConflito.length > 0) {
                if (!isUserAdmin) {
                    throw new Error(`Upload bloqueado: os meses ${mesesConflito.join(', ')} já possuem carga ativa para ${DIAG_CANAIS[canalKey].name}. Solicite a um Administrador a substituição.`);
                } else {
                    const ok = confirm(`Atenção Administrador: O arquivo contém dados dos meses ${mesesConflito.join(', ')} que já possuem carga ativa.\n\nDeseja prosseguir e substituir os dados existentes desses meses?`);
                    if (!ok) throw new Error('Operação de substituição cancelada.');
                }
            }

            const existingVolumes = DiagStorage.getVolume().filter(v => !(v.canal === canalKey && mesesIdentificados.has(v.mes)));
            for (const [key, vol] of Object.entries(volumeMap)) {
                const [mes, prod, mot, sub] = key.split('|');
                existingVolumes.push({
                    id: 'vol_' + Math.random().toString(36).substring(2, 9),
                    canal: canalKey,
                    mes: mes,
                    produto: prod,
                    motivo: mot,
                    submotivo: sub,
                    volume: vol
                });
            }
            DiagStorage.saveVolume(existingVolumes);

            // Registra cada mês identificado como carga ativa
            if (mesesIdentificados.size > 0) {
                mesesIdentificados.forEach(m => {
                    DiagStorage.registrarCarga({
                        canal: canalKey,
                        mes_ref: m,
                        total_linhas: rawRows.length,
                        volume_total: totalImportados,
                        tickets_processados: 0,
                        nome_arquivo: file.name
                    });
                });
            } else {
                DiagStorage.registrarCarga({
                    canal: canalKey,
                    mes_ref: defaultMes,
                    total_linhas: rawRows.length,
                    volume_total: totalImportados,
                    tickets_processados: 0,
                    nome_arquivo: file.name
                });
            }
        }

        if (statusEl) {
            statusEl.innerHTML = `<span style="color: #10b981;"><i class="fa-solid fa-circle-check"></i> ${totalImportados.toLocaleString('pt-BR')} registros importados com sucesso!</span>`;
        }

        showToast(`✅ Carga de ${DIAG_CANAIS[canalKey].name} concluída com sucesso!`, 'success', 6000);

        updateUploadCardsStatus();
        renderCargasRealizadasTable();
        renderCoverageMatrix();
        renderDeParaCounts();

        const diagDashboardView = document.getElementById('view-diag-dashboard');
        if (diagDashboardView && diagDashboardView.style.display !== 'none' && typeof renderDiagDashboardView === 'function') {
            renderDiagDashboardView();
        }

    } catch (err) {
        console.error('[Diagnóstico Upload Error]', err);
        if (statusEl) {
            statusEl.innerHTML = `<span style="color: #ef4444;"><i class="fa-solid fa-triangle-exclamation"></i> ${err.message}</span>`;
        }
        showToast('Erro ao importar planilha: ' + err.message, 'error', 8000);
    } finally {
        inputEl.value = '';
    }
}

// ==========================================================================
// RENDERIZAÇÃO: QUADRO DE CARGAS REALIZADAS
// ==========================================================================

function renderCargasRealizadasTable() {
    const tbody = document.getElementById('tbody-diag-cargas');
    const countBadge = document.getElementById('diag-cargas-count');
    if (!tbody) return;

    const canalFilter = document.getElementById('diag-filter-cargas-canal')?.value || 'TODOS';
    const searchQuery = document.getElementById('diag-search-cargas')?.value || '';

    const cargas = DiagStorage.listarCargas({ canal: canalFilter, busca: searchQuery });
    if (countBadge) countBadge.textContent = cargas.length;

    if (cargas.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Nenhuma carga mensal encontrada com os filtros selecionados.</td></tr>`;
        return;
    }

    const isUserAdmin = verificarPermissao('ADMIN');

    let html = '';
    cargas.forEach(c => {
        const canalDef = DIAG_CANAIS[c.canal] || { name: c.canal, icon: 'fa-file', color: '#888' };
        const dataHoraStr = c.data_importacao || c.data_hora ? new Date(c.data_importacao || c.data_hora).toLocaleString('pt-BR') : '-';
        const usuarioStr = c.usuario_nome || c.usuario_email || 'Usuário';

        html += `<tr>
            <td style="font-weight: 600; color: var(--text-main, var(--text-primary)); display: flex; align-items: center; gap: 0.4rem;">
                <i class="fa-solid ${canalDef.icon}" style="color: ${canalDef.color};"></i>
                ${canalDef.name}
            </td>
            <td><strong style="color: var(--color-primary);">${c.mes_ref}</strong></td>
            <td style="max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${c.nome_arquivo}">
                <i class="fa-solid fa-file-excel" style="color: #10b981; margin-right: 0.3rem;"></i>${c.nome_arquivo}
            </td>
            <td style="text-align: right;">${Number(c.total_linhas || 0).toLocaleString('pt-BR')}</td>
            <td style="text-align: right; font-weight: 600; color: var(--text-main, var(--text-primary));">${Number(c.volume_total || 0).toLocaleString('pt-BR')}</td>
            <td>${usuarioStr}</td>
            <td style="font-size: 0.76rem; color: var(--text-muted);">${dataHoraStr}</td>
            <td style="text-align: center;">
                ${isUserAdmin ? `<button type="button" class="diag-btn-danger-subtle" onclick="openModalConfirmDeleteCarga('${c.canal}', '${c.mes_ref}')" title="Excluir carga e liberar mês"><i class="fa-solid fa-trash-can"></i> Excluir</button>` : `<span style="font-size: 0.72rem; color: var(--text-muted);">Bloqueado</span>`}
            </td>
        </tr>`;
    });

    tbody.innerHTML = html;
}

// ==========================================================================
// RENDERIZAÇÃO: MATRIZ DE COBERTURA DOS MESES (2026) COM INTERATIVIDADE
// ==========================================================================

function renderCoverageMatrix() {
    const tbody = document.getElementById('tbody-diag-coverage');
    if (!tbody) return;

    const volumes = DiagStorage.getVolume();
    const ano = 2026;
    const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

    let html = '';
    for (const [key, canal] of Object.entries(DIAG_CANAIS)) {
        html += `<tr>
            <td style="font-weight: 700; color: var(--text-main, var(--text-primary)); display: flex; align-items: center; gap: 0.5rem;">
                <i class="fa-solid ${canal.icon}" style="color: ${canal.color}; width: 16px;"></i>
                ${canal.name}
            </td>`;

        for (const m of months) {
            const ym = `${ano}-${m}`;
            const volMonth = volumes
                .filter(v => v.canal === key && v.mes === ym)
                .reduce((acc, curr) => acc + (curr.volume || 0), 0);

            if (volMonth > 0) {
                html += `<td style="text-align: center;">
                    <span class="diag-coverage-badge status-ok" style="cursor: pointer;" onclick="handleCoverageCellClick('${key}', '${ym}', ${volMonth})" title="${volMonth.toLocaleString('pt-BR')} atendimentos carregados (Clique para gerenciar)">
                        <i class="fa-solid fa-check"></i> ${volMonth > 999 ? Math.round(volMonth/1000) + 'k' : volMonth}
                    </span>
                </td>`;
            } else {
                html += `<td style="text-align: center;">
                    <span class="diag-coverage-badge status-pending" title="Pendente de carga para ${m}/${ano}">
                        -
                    </span>
                </td>`;
            }
        }
        html += `</tr>`;
    }

    tbody.innerHTML = html;
}

function handleCoverageCellClick(canalKey, yearMonth, volume) {
    const canalDef = DIAG_CANAIS[canalKey] || { name: canalKey };
    const carga = DiagStorage.getCargaAtiva(canalKey, yearMonth);
    const isUserAdmin = verificarPermissao('ADMIN');

    let info = `Canal: ${canalDef.name}\nMês: ${yearMonth}\nVolume Apurado: ${volume.toLocaleString('pt-BR')} atendimentos\n`;
    if (carga) {
        info += `Arquivo: ${carga.nome_arquivo || '-'}\n`;
        info += `Responsável: ${carga.usuario_nome || carga.usuario_email || '-'}\n`;
        info += `Data de Carga: ${carga.data_importacao ? new Date(carga.data_importacao).toLocaleString('pt-BR') : '-'}\n`;
    }

    if (isUserAdmin) {
        info += '\nDeseja EXCLUIR esta carga para permitir um novo upload deste mês?';
        if (confirm(info)) {
            openModalConfirmDeleteCarga(canalKey, yearMonth);
        }
    } else {
        alert(info);
    }
}

// ==========================================================================
// CONTROLADORES DA ZONA ADMINISTRATIVA E MODAIS DE CONFIRMAÇÃO
// ==========================================================================

let _diagPendingDeleteCarga = { canal: null, mes: null };
let _diagPendingDeleteMes = { canal: null, mes: null };

function openModalConfirmDeleteCarga(canal, mes) {
    if (!verificarPermissao('ADMIN')) {
        alert('Acesso restrito ao perfil ADMIN.');
        return;
    }
    _diagPendingDeleteCarga = { canal, mes };
    const modal = document.getElementById('modal-diag-confirm-delete-carga');
    const canalEl = document.getElementById('modal-delete-carga-canal');
    const mesEl = document.getElementById('modal-delete-carga-mes');

    if (canalEl) canalEl.textContent = DIAG_CANAIS[canal]?.name || canal;
    if (mesEl) mesEl.textContent = mes;
    if (modal) modal.style.display = 'flex';
}

function closeModalConfirmDeleteCarga() {
    const modal = document.getElementById('modal-diag-confirm-delete-carga');
    if (modal) modal.style.display = 'none';
    _diagPendingDeleteCarga = { canal: null, mes: null };
}

function confirmDeleteCarga() {
    if (!_diagPendingDeleteCarga.canal || !_diagPendingDeleteCarga.mes) return;
    const ok = DiagStorage.excluirCarga(_diagPendingDeleteCarga.canal, _diagPendingDeleteCarga.mes);
    if (ok) {
        closeModalConfirmDeleteCarga();
        showToast('Carga excluída com sucesso! O mês agora está livre para nova importação.', 'success');
    }
}

function openModalConfirmDeleteMes() {
    if (!verificarPermissao('ADMIN')) {
        alert('Acesso restrito ao perfil ADMIN.');
        return;
    }
    const mes = document.getElementById('admin-delete-mes')?.value || '2026-08';
    const canal = document.getElementById('admin-delete-canal')?.value || 'TODOS';

    _diagPendingDeleteMes = { canal, mes };

    const modal = document.getElementById('modal-diag-confirm-delete-mes');
    const mesEl = document.getElementById('modal-delete-mes-alvo');
    const canalEl = document.getElementById('modal-delete-canal-alvo');

    if (mesEl) mesEl.textContent = mes;
    if (canalEl) canalEl.textContent = (canal === 'TODOS') ? 'Todos os Canais' : (DIAG_CANAIS[canal]?.name || canal);
    if (modal) modal.style.display = 'flex';
}

function closeModalConfirmDeleteMes() {
    const modal = document.getElementById('modal-diag-confirm-delete-mes');
    if (modal) modal.style.display = 'none';
    _diagPendingDeleteMes = { canal: null, mes: null };
}

function confirmDeleteMes() {
    if (!_diagPendingDeleteMes.mes) return;
    const ok = DiagStorage.excluirDadosMes(_diagPendingDeleteMes.mes, _diagPendingDeleteMes.canal);
    if (ok) {
        closeModalConfirmDeleteMes();
        showToast(`Dados de ${_diagPendingDeleteMes.mes} excluídos com sucesso!`, 'success');
    }
}

function openModalConfirmDeleteAll() {
    if (!verificarPermissao('ADMIN')) {
        alert('Acesso restrito ao perfil ADMIN.');
        return;
    }
    const modal = document.getElementById('modal-diag-confirm-delete-all');
    const inputKey = document.getElementById('input-confirm-delete-all-key');
    const btnSubmit = document.getElementById('btn-submit-delete-all');

    if (inputKey) inputKey.value = '';
    if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.style.opacity = '0.4';
        btnSubmit.style.cursor = 'not-allowed';
    }
    if (modal) modal.style.display = 'flex';
}

function closeModalConfirmDeleteAll() {
    const modal = document.getElementById('modal-diag-confirm-delete-all');
    if (modal) modal.style.display = 'none';
}

function checkDeleteAllInput() {
    const val = document.getElementById('input-confirm-delete-all-key')?.value || '';
    const btnSubmit = document.getElementById('btn-submit-delete-all');
    if (btnSubmit) {
        const isMatch = (val.trim().toUpperCase() === 'EXCLUIR');
        btnSubmit.disabled = !isMatch;
        btnSubmit.style.opacity = isMatch ? '1' : '0.4';
        btnSubmit.style.cursor = isMatch ? 'pointer' : 'not-allowed';
    }
}

function confirmDeleteAll() {
    const val = document.getElementById('input-confirm-delete-all-key')?.value || '';
    if (val.trim().toUpperCase() !== 'EXCLUIR') {
        alert('Palavra-chave incorreta. Digite EXCLUIR para confirmar.');
        return;
    }
    const ok = DiagStorage.excluirBaseCompleta();
    if (ok) {
        closeModalConfirmDeleteAll();
        showToast('Toda a base de Diagnóstico foi zerada com sucesso! As regras De-Para foram preservadas.', 'success', 7000);
    }
}

// ==========================================================================
// RENDERIZAÇÃO: DASHBOARD DIAGNÓSTICO DO CLIENTE
// ==========================================================================

let diagChartComposicao = null;
let diagChartHistorico = null;
let diagChartEfetividade = null;

function renderDiagDashboardView() {
    // 1. Popula dropdown de meses disponíveis a partir dos volumes e tickets existentes
    const volumes = DiagStorage.getVolume();
    const tickets = DiagStorage.getTickets();

    const monthSet = new Set();
    volumes.forEach(v => { if (v.mes) monthSet.add(v.mes); });
    tickets.forEach(t => { if (t.mes_fechamento) monthSet.add(t.mes_fechamento); });

    // Adiciona meses padrão 2026 caso a base esteja inicializando
    ['2026-08', '2026-07', '2026-06'].forEach(m => monthSet.add(m));

    const sortedMonths = Array.from(monthSet).sort().reverse();
    const selMes = document.getElementById('filter-diag-mes');

    // Mês padrão = mês mais recente com volume carregado (prioriza Central/Ligações).
    // Evita abrir o painel em um mês que só existe pela data de fechamento dos tickets (volume 0).
    const volByMonth = {};
    const ligByMonth = {};
    volumes.forEach(v => {
        if (!v.mes) return;
        const vol = Number(v.volume) || 0;
        volByMonth[v.mes] = (volByMonth[v.mes] || 0) + vol;
        if (v.canal === 'LIGACOES') ligByMonth[v.mes] = (ligByMonth[v.mes] || 0) + vol;
    });
    const defaultMonth = sortedMonths.find(m => ligByMonth[m] > 0) || sortedMonths.find(m => volByMonth[m] > 0) || sortedMonths[0];

    if (selMes) {
        const userPicked = selMes.dataset.userPicked === '1';
        const curVal = (userPicked && selMes.value && monthSet.has(selMes.value)) ? selMes.value : defaultMonth;
        selMes.innerHTML = sortedMonths.map(m => {
            const semVolume = !(volByMonth[m] > 0);
            return `<option value="${m}" ${m === curVal ? 'selected' : ''}>${getDiagMonthLabel(m)} (${m})${semVolume ? ' - sem volume' : ''}</option>`;
        }).join('');
        selMes.value = curVal;
        if (!selMes.dataset.pickListener) {
            selMes.addEventListener('change', () => { selMes.dataset.userPicked = '1'; });
            selMes.dataset.pickListener = '1';
        }
    }

    // 2. Renderiza a subvisão selecionada (Volumetria ou Efetividade)
    if (currentDiagSubView === 'efetividade') {
        renderDiagEfetividade();
    } else {
        renderDiagVolumetria();
    }
}

// --------------------------------------------------------------------------
// SUBVIEW 1: VOLUMETRIA (M-2, M-1, M, ÁRVORE HIERÁRQUICA E GRÁFICOS)
// --------------------------------------------------------------------------

function renderDiagVolumetria() {
    const selMes = document.getElementById('filter-diag-mes');
    const m0 = (selMes && selMes.value) ? selMes.value : '2026-08';
    const m1 = getPreviousYearMonth(m0, 1);
    const m2 = getPreviousYearMonth(m0, 2);

    const selCanal = document.getElementById('filter-diag-canal')?.value || 'all';
    const selProd = document.getElementById('filter-diag-produto')?.value || 'all';
    const searchVal = (document.getElementById('filter-diag-search')?.value || '').toLowerCase().trim();

    // Atualiza cabeçalhos da tabela com os nomes dos 3 meses
    const thM0 = document.getElementById('th-diag-m0');
    const thM1 = document.getElementById('th-diag-m1');
    const thM2 = document.getElementById('th-diag-m2');
    if (thM0) thM0.textContent = getDiagMonthLabel(m0).toUpperCase();
    if (thM1) thM1.textContent = getDiagMonthLabel(m1).toUpperCase();
    if (thM2) thM2.textContent = getDiagMonthLabel(m2).toUpperCase();

    const allVolumes = DiagStorage.getVolume();

    // Popula produtos no select de filtros
    const selProdEl = document.getElementById('filter-diag-produto');
    if (selProdEl && selProdEl.options.length <= 1) {
        const prodSet = new Set();
        allVolumes.forEach(v => { if (v.produto) prodSet.add(v.produto); });
        const curP = selProdEl.value || 'all';
        selProdEl.innerHTML = '<option value="all">Todos os Produtos</option>' +
            Array.from(prodSet).sort().map(p => `<option value="${p}" ${p === curP ? 'selected' : ''}>${p}</option>`).join('');
    }

    // Filtra por canal se especificado
    const filtered = allVolumes.filter(v => {
        if (selCanal && selCanal !== 'all' && selCanal !== 'TODOS' && v.canal !== selCanal) return false;
        if (selProd && selProd !== 'all' && selProd !== 'TODOS' && v.produto !== selProd) return false;
        return true;
    });

    // Constrói árvore hierárquica: Produto -> Motivo -> Submotivo
    // tree = { [produto]: { totalM0, totalM1, totalM2, motivos: { [motivo]: { totalM0, totalM1, totalM2, submotivos: { [sub]: { m0, m1, m2 } } } } } }
    const tree = {};
    let totalGeralM0 = 0;
    let totalGeralM1 = 0;
    let totalGeralM2 = 0;

    const channelTotalsM0 = { LIGACOES: 0, CHAT: 0, WHATSAPP: 0, URA: 0 };

    for (const row of filtered) {
        const prod = row.produto || 'Não Classificado';
        const mot = row.motivo || 'Outros';
        const sub = row.submotivo || '-';
        const vol = Number(row.volume) || 0;

        if (row.mes === m0 && channelTotalsM0[row.canal] !== undefined) {
            channelTotalsM0[row.canal] += vol;
        }

        if (row.mes !== m0 && row.mes !== m1 && row.mes !== m2) continue;

        if (!tree[prod]) {
            tree[prod] = { m0: 0, m1: 0, m2: 0, motivos: {} };
        }
        if (!tree[prod].motivos[mot]) {
            tree[prod].motivos[mot] = { m0: 0, m1: 0, m2: 0, submotivos: {} };
        }
        if (!tree[prod].motivos[mot].submotivos[sub]) {
            tree[prod].motivos[mot].submotivos[sub] = { m0: 0, m1: 0, m2: 0 };
        }

        if (row.mes === m0) {
            tree[prod].m0 += vol;
            tree[prod].motivos[mot].m0 += vol;
            tree[prod].motivos[mot].submotivos[sub].m0 += vol;
            totalGeralM0 += vol;
        } else if (row.mes === m1) {
            tree[prod].m1 += vol;
            tree[prod].motivos[mot].m1 += vol;
            tree[prod].motivos[mot].submotivos[sub].m1 += vol;
            totalGeralM1 += vol;
        } else if (row.mes === m2) {
            tree[prod].m2 += vol;
            tree[prod].motivos[mot].m2 += vol;
            tree[prod].motivos[mot].submotivos[sub].m2 += vol;
            totalGeralM2 += vol;
        }
    }

    // Atualiza KPIs
    const kpiTotal = document.getElementById('kpi-diag-vol-total');
    const kpiMesLabel = document.getElementById('kpi-diag-vol-mes-label');
    const kpiVar = document.getElementById('kpi-diag-vol-var');
    const kpiVarSub = document.getElementById('kpi-diag-vol-var-sub');
    const kpiTopCanal = document.getElementById('kpi-diag-top-canal');
    const kpiTopCanalSub = document.getElementById('kpi-diag-top-canal-sub');
    const kpiTopMotivo = document.getElementById('kpi-diag-top-motivo');
    const kpiTopMotivoSub = document.getElementById('kpi-diag-top-motivo-sub');

    if (kpiTotal) kpiTotal.textContent = totalGeralM0.toLocaleString('pt-BR');
    if (kpiMesLabel) kpiMesLabel.textContent = 'Fechamento ' + getDiagMonthLabel(m0);

    // Variação M vs M-1
    let varPct = 0;
    if (totalGeralM1 > 0) {
        varPct = ((totalGeralM0 - totalGeralM1) / totalGeralM1) * 100;
    }
    if (kpiVar) {
        const sign = varPct > 0 ? '+' : '';
        if (totalGeralM1 > 0) {
            kpiVar.textContent = sign + varPct.toFixed(1).replace('.', ',') + '%';
            kpiVar.style.color = varPct > 0 ? '#ef4444' : '#10b981'; // Em SAC, aumento de volume é alerta vermelho
        } else {
            kpiVar.textContent = '—'; // Sem base no mês anterior para comparar
            kpiVar.style.color = 'var(--text-muted)';
        }
    }
    if (kpiVarSub) {
        const diffAbs = totalGeralM0 - totalGeralM1;
        const sign = diffAbs > 0 ? '+' : '';
        kpiVarSub.textContent = sign + diffAbs.toLocaleString('pt-BR') + ' vs ' + getDiagMonthLabel(m1);
    }

    // Canal Líder
    let leaderCanal = '-';
    let leaderVol = -1;
    for (const [c, v] of Object.entries(channelTotalsM0)) {
        if (v > leaderVol) {
            leaderVol = v;
            leaderCanal = DIAG_CANAIS[c]?.name || c;
        }
    }
    if (leaderVol <= 0) { leaderCanal = '-'; leaderVol = 0; }
    if (kpiTopCanal) kpiTopCanal.textContent = leaderCanal;
    if (kpiTopCanalSub) {
        const pct = totalGeralM0 > 0 ? ((leaderVol / totalGeralM0) * 100).toFixed(1) : 0;
        kpiTopCanalSub.textContent = leaderVol.toLocaleString('pt-BR') + ' chamados (' + pct + '%)';
    }

    // Top Motivo Geral
    let topMotivoName = '-';
    let topMotivoVol = -1;
    for (const [prod, prodData] of Object.entries(tree)) {
        for (const [mot, motData] of Object.entries(prodData.motivos)) {
            if (motData.m0 > topMotivoVol) {
                topMotivoVol = motData.m0;
                topMotivoName = mot;
            }
        }
    }
    if (topMotivoVol <= 0) { topMotivoName = '-'; topMotivoVol = 0; }
    if (kpiTopMotivo) kpiTopMotivo.textContent = topMotivoName;
    if (kpiTopMotivoSub) {
        const pct = totalGeralM0 > 0 ? ((topMotivoVol / totalGeralM0) * 100).toFixed(1) : 0;
        kpiTopMotivoSub.textContent = topMotivoVol.toLocaleString('pt-BR') + ' contatos (' + pct + '%)';
    }

    // Montagem da Tabela Hierárquica
    const tbody = document.getElementById('tbody-diag-volumetria');
    if (tbody) {
        let rowsHtml = '';
        let accPctCumulativo = 0;

        // Ordena produtos por volume no mês M0 desc
        const sortedProds = Object.entries(tree).sort((a, b) => b[1].m0 - a[1].m0);

        let rowCounter = 0;
        for (const [prodName, prodData] of sortedProds) {
            if (searchVal && !prodName.toLowerCase().includes(searchVal)) {
                // Se a pesquisa não der match no produto, verifica se dá em algum motivo
                const hasMotMatch = Object.keys(prodData.motivos).some(m => m.toLowerCase().includes(searchVal));
                if (!hasMotMatch) continue;
            }

            const prodId = 'tree_p_' + (++rowCounter);
            const pctProd = totalGeralM0 > 0 ? ((prodData.m0 / totalGeralM0) * 100) : 0;
            const deltaProd = prodData.m1 > 0 ? (((prodData.m0 - prodData.m1) / prodData.m1) * 100) : 0;

            rowsHtml += `<tr class="diag-tree-row diag-tree-row-produto" data-tree-id="${prodId}">
                <td style="padding-left: 0.75rem;">
                    <span class="diag-tree-toggle ${searchVal ? 'open' : ''}" onclick="toggleDiagTreeRow('${prodId}')"><i class="fa-solid fa-chevron-right"></i></span>
                    <i class="fa-solid fa-cube" style="color: var(--color-primary); margin-right: 0.35rem;"></i>
                    <strong>${prodName}</strong>
                </td>
                <td style="text-align: right; font-weight: 600;">${prodData.m2.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 600;">${prodData.m1.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700; color: var(--text-main, var(--text-primary));">${prodData.m0.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 600; color: ${deltaProd > 0 ? '#ef4444' : '#10b981'}">
                    ${deltaProd !== 0 ? (deltaProd > 0 ? '+' : '') + deltaProd.toFixed(1) + '%' : '-'}
                </td>
                <td style="text-align: right; font-weight: 700; color: var(--color-primary);">${pctProd.toFixed(1)}%</td>
                <td style="text-align: right; color: var(--text-muted);">-</td>
            </tr>`;

            // Motivos dentro deste produto
            const sortedMotivos = Object.entries(prodData.motivos).sort((a, b) => b[1].m0 - a[1].m0);
            for (const [motName, motData] of sortedMotivos) {
                if (searchVal && !prodName.toLowerCase().includes(searchVal) && !motName.toLowerCase().includes(searchVal)) {
                    continue;
                }

                const motId = prodId + '_m_' + (++rowCounter);
                const pctMot = totalGeralM0 > 0 ? ((motData.m0 / totalGeralM0) * 100) : 0;
                accPctCumulativo += pctMot;
                const deltaMot = motData.m1 > 0 ? (((motData.m0 - motData.m1) / motData.m1) * 100) : 0;

                rowsHtml += `<tr class="diag-tree-row diag-tree-row-motivo" data-parent-id="${prodId}" data-tree-id="${motId}" style="${searchVal ? '' : 'display: none;'}">
                    <td style="padding-left: 2rem;">
                        <span class="diag-tree-toggle" onclick="toggleDiagTreeRow('${motId}')"><i class="fa-solid fa-chevron-right"></i></span>
                        <i class="fa-regular fa-folder-open" style="color: #f59e0b; margin-right: 0.35rem;"></i>
                        <span>${motName}</span>
                    </td>
                    <td style="text-align: right;">${motData.m2.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right;">${motData.m1.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; font-weight: 600; color: var(--text-main, var(--text-primary));">${motData.m0.toLocaleString('pt-BR')}</td>
                    <td style="text-align: right; color: ${deltaMot > 0 ? '#ef4444' : '#10b981'}">
                        ${deltaMot !== 0 ? (deltaMot > 0 ? '+' : '') + deltaMot.toFixed(1) + '%' : '-'}
                    </td>
                    <td style="text-align: right; font-weight: 600;">${pctMot.toFixed(2)}%</td>
                    <td style="text-align: right; font-size: 0.78rem; color: var(--text-secondary);">${accPctCumulativo.toFixed(1)}%</td>
                </tr>`;

                // Submotivos dentro deste motivo
                const sortedSubs = Object.entries(motData.submotivos).sort((a, b) => b[1].m0 - a[1].m0);
                for (const [subName, subData] of sortedSubs) {
                    const pctSub = totalGeralM0 > 0 ? ((subData.m0 / totalGeralM0) * 100) : 0;
                    const deltaSub = subData.m1 > 0 ? (((subData.m0 - subData.m1) / subData.m1) * 100) : 0;

                    rowsHtml += `<tr class="diag-tree-row diag-tree-row-submotivo" data-parent-id="${motId}" style="display: none;">
                        <td style="padding-left: 3.5rem;">
                            <i class="fa-solid fa-arrow-turn-down-right" style="color: var(--text-muted); font-size: 0.75rem; margin-right: 0.4rem;"></i>
                            <span style="color: var(--text-secondary);">${subName}</span>
                        </td>
                        <td style="text-align: right; font-size: 0.8rem; color: var(--text-muted);">${subData.m2.toLocaleString('pt-BR')}</td>
                        <td style="text-align: right; font-size: 0.8rem; color: var(--text-muted);">${subData.m1.toLocaleString('pt-BR')}</td>
                        <td style="text-align: right; font-size: 0.82rem; color: var(--text-secondary);">${subData.m0.toLocaleString('pt-BR')}</td>
                        <td style="text-align: right; font-size: 0.78rem; color: ${deltaSub > 0 ? '#ef4444' : '#10b981'}">
                            ${deltaSub !== 0 ? (deltaSub > 0 ? '+' : '') + deltaSub.toFixed(1) + '%' : '-'}
                        </td>
                        <td style="text-align: right; font-size: 0.8rem; color: var(--text-muted);">${pctSub.toFixed(2)}%</td>
                        <td style="text-align: right; color: var(--text-muted);">-</td>
                    </tr>`;
                }
            }
        }

        if (sortedProds.length === 0) {
            rowsHtml = `<tr><td colspan="7" style="text-align: center; padding: 2.5rem; color: var(--text-muted);">
                <i class="fa-solid fa-inbox" style="font-size: 2rem; margin-bottom: 0.5rem; display: block;"></i>
                Nenhum registro de volumetria encontrado para os filtros selecionados.<br>
                <button type="button" class="btn btn-primary" onclick="switchToView('diag-import')" style="margin-top: 1rem; font-size: 0.82rem;">
                    <i class="fa-solid fa-cloud-arrow-up" style="margin-right: 0.35rem;"></i> Carregar Planilhas dos Canais
                </button>
            </td></tr>`;
        }

        tbody.innerHTML = rowsHtml;
    }

    // Atualiza totais do rodapé da tabela
    const footM2 = document.getElementById('tfoot-diag-m2');
    const footM1 = document.getElementById('tfoot-diag-m1');
    const footM0 = document.getElementById('tfoot-diag-m0');
    const footVar = document.getElementById('tfoot-diag-var');
    if (footM2) footM2.textContent = totalGeralM2.toLocaleString('pt-BR');
    if (footM1) footM1.textContent = totalGeralM1.toLocaleString('pt-BR');
    if (footM0) footM0.textContent = totalGeralM0.toLocaleString('pt-BR');
    if (footVar) {
        footVar.textContent = (varPct !== 0 ? (varPct > 0 ? '+' : '') + varPct.toFixed(1) + '%' : '-');
        footVar.style.color = varPct > 0 ? '#ef4444' : '#10b981';
    }

    // Gráficos Chart.js
    renderDiagVolumetriaCharts(tree, m0, m1, m2, allVolumes);
}

function toggleDiagTreeRow(treeId) {
    const parentRow = document.querySelector(`tr[data-tree-id="${treeId}"]`);
    if (!parentRow) return;

    const toggleIcon = parentRow.querySelector('.diag-tree-toggle');
    const isOpen = toggleIcon && toggleIcon.classList.contains('open');

    if (toggleIcon) toggleIcon.classList.toggle('open', !isOpen);

    // Seleciona todos os filhos diretos
    const children = document.querySelectorAll(`tr[data-parent-id="${treeId}"]`);
    children.forEach(child => {
        child.style.display = isOpen ? 'none' : '';
        // Se estiver fechando, fecha recursivamente netos
        if (isOpen && child.getAttribute('data-tree-id')) {
            const childId = child.getAttribute('data-tree-id');
            const subToggle = child.querySelector('.diag-tree-toggle');
            if (subToggle) subToggle.classList.remove('open');
            document.querySelectorAll(`tr[data-parent-id="${childId}"]`).forEach(grandChild => {
                grandChild.style.display = 'none';
            });
        }
    });
}

function expandAllDiagTree() {
    document.querySelectorAll('.diag-tree-row').forEach(r => r.style.display = '');
    document.querySelectorAll('.diag-tree-toggle').forEach(t => t.classList.add('open'));
}

function collapseAllDiagTree() {
    document.querySelectorAll('.diag-tree-row-motivo, .diag-tree-row-submotivo').forEach(r => r.style.display = 'none');
    document.querySelectorAll('.diag-tree-toggle').forEach(t => t.classList.remove('open'));
}

function renderDiagVolumetriaCharts(tree, m0, m1, m2, allVolumes) {
    if (typeof Chart === 'undefined') return;
    const isLight = document.body.classList.contains('light-theme');

    // 1. Gráfico de Rosca Explodida: Composição de Produtos Mês Atual com Callout % ao lado
    const canvasComp = document.getElementById('chart-diag-composicao');
    if (canvasComp) {
        if (diagChartComposicao) diagChartComposicao.destroy();

        const sortedProds = Object.entries(tree).sort((a, b) => b[1].m0 - a[1].m0);
        const top5 = sortedProds.slice(0, 5);
        const othersVol = sortedProds.slice(5).reduce((acc, curr) => acc + curr[1].m0, 0);

        const rawLabels = top5.map(p => p[0]);
        const dataVals = top5.map(p => p[1].m0);
        if (othersVol > 0) {
            rawLabels.push('Outros Produtos');
            dataVals.push(othersVol);
        }

        const totalComp = dataVals.reduce((a, b) => a + b, 0);
        const labelsWithPct = rawLabels.map((lbl, idx) => {
            const val = dataVals[idx] || 0;
            const pct = totalComp > 0 ? ((val / totalComp) * 100).toFixed(1).replace('.', ',') : '0,0';
            return `${lbl} (${pct}%)`;
        });

        const palette = ['#eb5c27', '#10b981', '#6366f1', '#f59e0b', '#ec4899', '#94a3b8'];

        // Plugin de Vista Explodida: desenha linhas de chamada (leader lines) e % ao lado de cada fatia
        const explodedCalloutPlugin = {
            id: 'explodedCalloutPlugin',
            afterDatasetsDraw(chart) {
                const { ctx } = chart;
                const meta = chart.getDatasetMeta(0);
                if (!meta || !meta.data || meta.data.length === 0) return;

                const dataset = chart.data.datasets[0];
                const total = (dataset.data || []).reduce((a, b) => a + (Number(b) || 0), 0);
                if (total <= 0) return;

                const lightNow = document.body.classList.contains('light-theme');
                const textColor = lightNow ? '#0f172a' : '#f8fafc';
                const subTextColor = lightNow ? '#64748b' : '#94a3b8';

                // Coleta pontos de chamada separados por lado (direito / esquerdo) para evitar colisão vertical
                const leftItems = [];
                const rightItems = [];

                meta.data.forEach((arc, index) => {
                    const val = Number(dataset.data[index]) || 0;
                    if (val <= 0 || !chart.getDataVisibility(index)) return;

                    const pct = (val / total) * 100;
                    const midAngle = (arc.startAngle + arc.endAngle) / 2;
                    const cos = Math.cos(midAngle);
                    const sin = Math.sin(midAngle);

                    // Considera o deslocamento radial (offset) da vista explodida
                    const arcX = arc.x;
                    const arcY = arc.y;
                    const outerR = arc.outerRadius;

                    const sx = arcX + cos * (outerR - 2);
                    const sy = arcY + sin * (outerR - 2);
                    const ex = arcX + cos * (outerR + 13);
                    const ey = arcY + sin * (outerR + 13);

                    const isRight = cos >= 0;
                    const item = {
                        index,
                        pctText: pct.toFixed(1).replace('.', ',') + '%',
                        color: palette[index % palette.length],
                        sx,
                        sy,
                        ex,
                        ey,
                        isRight
                    };

                    if (isRight) rightItems.push(item);
                    else leftItems.push(item);
                });

                const resolveCollisions = (items, minY, maxY) => {
                    items.sort((a, b) => a.ey - b.ey);
                    const minGap = 16;
                    for (let i = 1; i < items.length; i++) {
                        if (items[i].ey - items[i - 1].ey < minGap) {
                            items[i].ey = items[i - 1].ey + minGap;
                        }
                    }
                    // Se passou do limite inferior, empurra de baixo para cima
                    if (items.length > 0 && items[items.length - 1].ey > maxY) {
                        items[items.length - 1].ey = maxY;
                        for (let i = items.length - 2; i >= 0; i--) {
                            if (items[i + 1].ey - items[i].ey < minGap) {
                                items[i].ey = Math.max(minY, items[i + 1].ey - minGap);
                            }
                        }
                    }
                };

                const topBound = chart.chartArea.top + 8;
                const bottomBound = chart.chartArea.bottom - 8;
                resolveCollisions(rightItems, topBound, bottomBound);
                resolveCollisions(leftItems, topBound, bottomBound);

                ctx.save();
                [...rightItems, ...leftItems].forEach(item => {
                    const hx = item.ex + (item.isRight ? 10 : -10);
                    const hy = item.ey;

                    // Linha guia (leader line)
                    ctx.beginPath();
                    ctx.moveTo(item.sx, item.sy);
                    ctx.lineTo(item.ex, hy);
                    ctx.lineTo(hx, hy);
                    ctx.strokeStyle = item.color;
                    ctx.lineWidth = 1.6;
                    ctx.stroke();

                    // Ponto na borda da fatia
                    ctx.beginPath();
                    ctx.arc(item.sx, item.sy, 2.5, 0, Math.PI * 2);
                    ctx.fillStyle = item.color;
                    ctx.fill();

                    // Indicador % ao lado da linha
                    ctx.font = '700 11px Outfit, sans-serif';
                    ctx.fillStyle = textColor;
                    ctx.textAlign = item.isRight ? 'left' : 'right';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(item.pctText, hx + (item.isRight ? 4 : -4), hy);
                });

                // Volume total centralizado no anel
                const firstArc = meta.data[0];
                if (firstArc) {
                    const centerX = chart.chartArea.left + (chart.chartArea.right - chart.chartArea.left) / 2;
                    const centerY = chart.chartArea.top + (chart.chartArea.bottom - chart.chartArea.top) / 2;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.font = '600 10px Outfit, sans-serif';
                    ctx.fillStyle = subTextColor;
                    ctx.fillText('TOTAL', centerX, centerY - 9);
                    ctx.font = '700 14px Outfit, sans-serif';
                    ctx.fillStyle = textColor;
                    ctx.fillText(total.toLocaleString('pt-BR'), centerX, centerY + 8);
                }
                ctx.restore();
            }
        };

        diagChartComposicao = new Chart(canvasComp.getContext('2d'), {
            type: 'doughnut',
            data: {
                labels: labelsWithPct,
                datasets: [{
                    data: dataVals,
                    backgroundColor: palette,
                    borderWidth: 0,
                    offset: dataVals.map((_, idx) => idx === 0 ? 12 : 7),
                    spacing: 3,
                    borderRadius: 4,
                    hoverOffset: 16
                }]
            },
            plugins: [explodedCalloutPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: { top: 24, bottom: 24, left: 48, right: 16 }
                },
                plugins: {
                    legend: {
                        position: 'right',
                        labels: {
                            color: isLight ? '#1e293b' : '#f8fafc',
                            font: { family: 'Outfit', size: 11, weight: '600' },
                            padding: 12,
                            boxWidth: 14,
                            boxHeight: 10
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(ctx) {
                                const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                                const val = ctx.raw || 0;
                                const pct = total > 0 ? ((val / total) * 100).toFixed(1).replace('.', ',') : '0,0';
                                const baseName = rawLabels[ctx.dataIndex] || ctx.label;
                                return ` ${baseName}: ${val.toLocaleString('pt-BR')} (${pct}%)`;
                            }
                        }
                    }
                },
                cutout: '62%'
            }
        });
    }

    // NOVO RELATÓRIO: Gráfico Top 8 Motivos + Curva de Pareto e Detalhes
    renderDiagTopMotivosPareto(allVolumes, m0, m1, m2);

    // 2. Gráfico de Barras Empilhadas: Histórico dos 3 meses por Canal
    const canvasHist = document.getElementById('chart-diag-historico-canais');
    if (canvasHist) {
        if (diagChartHistorico) diagChartHistorico.destroy();

        const months = [m2, m1, m0];
        const monthLabels = months.map(m => getDiagMonthLabel(m));

        const datasets = Object.entries(DIAG_CANAIS).map(([key, canal]) => {
            const dataVals = months.map(m => {
                return allVolumes
                    .filter(v => v.canal === key && v.mes === m)
                    .reduce((acc, curr) => acc + (curr.volume || 0), 0);
            });
            return {
                label: canal.name,
                data: dataVals,
                backgroundColor: canal.color,
                borderRadius: 4
            };
        });

        diagChartHistorico = new Chart(canvasHist.getContext('2d'), {
            type: 'bar',
            data: {
                labels: monthLabels,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        stacked: true,
                        ticks: { color: isLight ? '#475569' : '#92ab9e', font: { family: 'Outfit' } },
                        grid: { display: false }
                    },
                    y: {
                        stacked: true,
                        ticks: { color: isLight ? '#475569' : '#92ab9e', font: { family: 'Outfit' } },
                        grid: { color: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.06)' }
                    }
                },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: isLight ? '#1e293b' : '#f8fafc', font: { family: 'Outfit', size: 11, weight: '600' } }
                    }
                }
            }
        });
    }
}

// --------------------------------------------------------------------------
// SUBVIEW 2: EFETIVIDADE (SLA 7 DIAS - TABELÃO DE CHAMADOS)
// --------------------------------------------------------------------------

function renderDiagEfetividade() {
    const anoFilter = parseInt(document.getElementById('filter-diag-efet-ano')?.value || '2026', 10);
    const grupoFilter = document.getElementById('filter-diag-efet-grupo')?.value || 'all';

    const allTickets = DiagStorage.getTickets();

    // Popula grupos no dropdown de filtros
    const groupSet = new Set();
    allTickets.forEach(t => { if (t.grupo_ticket) groupSet.add(t.grupo_ticket); });
    const selGrupo = document.getElementById('filter-diag-efet-grupo');
    if (selGrupo && selGrupo.options.length <= 1) {
        const sortedGroups = Array.from(groupSet).sort();
        const curG = selGrupo.value || 'all';
        selGrupo.innerHTML = '<option value="all">Todos os Grupos</option>' +
            sortedGroups.map(g => `<option value="${g}" ${g === curG ? 'selected' : ''}>${g}</option>`).join('');
    }

    const filteredTickets = allTickets.filter(t => {
        if (!t.mes_fechamento || !t.mes_fechamento.startsWith(String(anoFilter))) return false;
        if (grupoFilter && grupoFilter !== 'all' && grupoFilter !== 'TODOS' && t.grupo_ticket !== grupoFilter) return false;
        return true;
    });

    // Apuração mensal (JAN a DEZ)
    const monthsData = [];
    const monthsNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

    let anoTotalDentro = 0;
    let anoTotalFora = 0;

    for (let i = 1; i <= 12; i++) {
        const mStr = String(i).padStart(2, '0');
        const ym = `${anoFilter}-${mStr}`;
        const monthTickets = filteredTickets.filter(t => t.mes_fechamento === ym);

        const total = countDiagTickets(monthTickets);
        const dentro = countDiagTickets(monthTickets, t => t.dentro_prazo);
        const fora = total - dentro;
        const pct = total > 0 ? ((dentro / total) * 100) : null;

        anoTotalDentro += dentro;
        anoTotalFora += fora;

        monthsData.push({
            mesNum: mStr,
            mesNome: monthsNames[i - 1],
            ym,
            total,
            dentro,
            fora,
            pct
        });
    }

    const anoTotalChamados = anoTotalDentro + anoTotalFora;
    const anoPctGeral = anoTotalChamados > 0 ? ((anoTotalDentro / anoTotalChamados) * 100) : 0;

    // Atualiza KPIs de Efetividade
    const kpiSlaPct = document.getElementById('kpi-diag-sla-pct');
    const kpiSlaStatus = document.getElementById('kpi-diag-sla-status');
    const kpiNoPrazo = document.getElementById('kpi-diag-tickets-noprazo');
    const kpiForaPrazo = document.getElementById('kpi-diag-tickets-foraprazo');
    const kpiTotalTickets = document.getElementById('kpi-diag-tickets-total');

    if (kpiSlaPct) kpiSlaPct.textContent = anoTotalChamados > 0 ? anoPctGeral.toFixed(2) + '%' : '-';
    if (kpiSlaStatus) {
        if (anoTotalChamados === 0) {
            kpiSlaStatus.textContent = 'SEM DADOS';
            kpiSlaStatus.className = 'diag-badge-prazo';
        } else if (anoPctGeral >= DIAG_SLA_TARGET_PCT) {
            kpiSlaStatus.innerHTML = '<i class="fa-solid fa-circle-check"></i> META ATINGIDA (>= 96,10%)';
            kpiSlaStatus.className = 'diag-badge-prazo dentro';
        } else {
            kpiSlaStatus.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> ABAIXO DA META (< 96,10%)';
            kpiSlaStatus.className = 'diag-badge-prazo fora';
        }
    }
    if (kpiNoPrazo) kpiNoPrazo.textContent = anoTotalDentro.toLocaleString('pt-BR');
    if (kpiForaPrazo) kpiForaPrazo.textContent = anoTotalFora.toLocaleString('pt-BR');
    if (kpiTotalTickets) kpiTotalTickets.textContent = anoTotalChamados.toLocaleString('pt-BR');

    // NOVO RELATÓRIO: Efetividade Geral com Barras + Meta 96,1% + YTD
    renderDiagEfetividadeGeral(filteredTickets, anoFilter);

    // NOVO RELATÓRIO: Chamados em Atraso (> 7 dias diário)
    renderDiagChamadosAtraso(filteredTickets, anoFilter);

    // NOVO RELATÓRIO: Matriz de Efetividade por Grupo com Mapa de Conformidade (Pág. 20)
    renderDiagMatrizEfetividadeGrupos(filteredTickets, anoFilter);

    // Tabela 1: Mensal (Auditável)
    const tbodyMes = document.getElementById('tbody-diag-efet-meses');
    if (tbodyMes) {
        let html = '';
        for (const m of monthsData) {
            let statusBadge = '-';
            if (m.total > 0) {
                if (m.pct >= DIAG_SLA_TARGET_PCT) {
                    statusBadge = `<span class="diag-badge-prazo dentro"><i class="fa-solid fa-check"></i> ${m.pct.toFixed(2)}%</span>`;
                } else {
                    statusBadge = `<span class="diag-badge-prazo fora"><i class="fa-solid fa-xmark"></i> ${m.pct.toFixed(2)}%</span>`;
                }
            }

            html += `<tr>
                <td style="font-weight: 700; color: var(--text-main, var(--text-primary));">${m.mesNome}/${anoFilter}</td>
                <td style="text-align: right; font-weight: 600;">${m.total.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; color: #10b981; font-weight: 600;">${m.dentro.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; color: #ef4444; font-weight: 600;">${m.fora.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700;">${m.pct !== null ? m.pct.toFixed(2) + '%' : '-'}</td>
                <td style="text-align: center;">${statusBadge}</td>
            </tr>`;
        }
        tbodyMes.innerHTML = html;
    }

    // Tabela 2: Por Grupo de Ticket
    const tbodyGrupo = document.getElementById('tbody-diag-efet-grupos');
    if (tbodyGrupo) {
        const groupMap = {};
        for (const t of filteredTickets) {
            const g = t.grupo_ticket || 'Outros';
            const q = Number(t.qtd || 1);
            if (!groupMap[g]) groupMap[g] = { total: 0, dentro: 0, fora: 0 };
            groupMap[g].total += q;
            if (t.dentro_prazo) groupMap[g].dentro += q;
            else groupMap[g].fora += q;
        }

        const sortedGroups = Object.entries(groupMap).sort((a, b) => b[1].total - a[1].total);
        let gHtml = '';
        for (const [grpName, grpData] of sortedGroups) {
            const pct = grpData.total > 0 ? ((grpData.dentro / grpData.total) * 100) : 0;
            const badge = pct >= DIAG_SLA_TARGET_PCT ?
                `<span class="diag-badge-prazo dentro">${pct.toFixed(1)}%</span>` :
                `<span class="diag-badge-prazo fora">${pct.toFixed(1)}%</span>`;

            gHtml += `<tr>
                <td style="font-weight: 600; color: var(--text-main, var(--text-primary));">${grpName}</td>
                <td style="text-align: right;">${grpData.total.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; color: #10b981;">${grpData.dentro.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; color: #ef4444;">${grpData.fora.toLocaleString('pt-BR')}</td>
                <td style="text-align: right; font-weight: 700;">${badge}</td>
            </tr>`;
        }

        if (sortedGroups.length === 0) {
            gHtml = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Nenhum chamado apurado neste período.</td></tr>';
        }
        tbodyGrupo.innerHTML = gHtml;
    }
}

// ==========================================================================
// RENDERIZAÇÃO: IMPORTAÇÃO E GESTÃO DE DE-PARA
// ==========================================================================

let currentDeParaTab = 'IA'; // 'IA' | 'CENTRAL' | 'UNMAPPED'
let deParaPage = 1;
const DEPARA_PAGE_SIZE = 50;

function switchDeParaTab(tab) {
    currentDeParaTab = tab;
    deParaPage = 1;

    document.querySelectorAll('.diag-depara-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });

    renderDeParaTable();
}

function renderDeParaCounts() {
    const custom = DiagStorage.getCustomDePara();
    const countIa = Object.keys(SEED_DEPARA_IA).length + custom.filter(r => r.tipo === 'IA').length;
    const countCentral = Object.keys(SEED_DEPARA_CENTRAL).length + custom.filter(r => r.tipo === 'CENTRAL').length;

    const elIa = document.getElementById('count-depara-ia');
    const elCentral = document.getElementById('count-depara-central');
    const elUnmapped = document.getElementById('count-depara-unmapped');
    const elTotal = document.getElementById('label-depara-total-regras');

    if (elIa) elIa.textContent = countIa.toLocaleString('pt-BR');
    if (elCentral) elCentral.textContent = countCentral.toLocaleString('pt-BR');
    if (elUnmapped) elUnmapped.textContent = '0';
    if (elTotal) elTotal.textContent = (countIa + countCentral).toLocaleString('pt-BR');
}

function renderDeParaTable() {
    const tbody = document.getElementById('tbody-diag-depara');
    if (!tbody) return;

    renderDeParaCounts();

    const search = (document.getElementById('input-search-depara')?.value || '').toLowerCase().trim();
    const custom = DiagStorage.getCustomDePara();

    let allRules = [];
    if (currentDeParaTab === 'IA') {
        // Regras de IA
        for (const [k, v] of Object.entries(SEED_DEPARA_IA)) {
            allRules.push({ tipo: 'IA', chave: k, produto: v.produto, motivo: v.motivo, submotivo: v.submotivo, origem: 'Base' });
        }
        for (const c of custom.filter(r => r.tipo === 'IA')) {
            allRules.unshift({ tipo: 'IA', chave: c.chave_origem, produto: c.dest_produto, motivo: c.dest_motivo, submotivo: c.dest_submotivo, origem: 'Custom' });
        }
    } else if (currentDeParaTab === 'CENTRAL') {
        // Regras da Central
        for (const [k, v] of Object.entries(SEED_DEPARA_CENTRAL)) {
            allRules.push({ tipo: 'CENTRAL', chave: k, produto: v.produto, motivo: v.motivo, submotivo: v.submotivo, origem: 'Base' });
        }
        for (const c of custom.filter(r => r.tipo === 'CENTRAL')) {
            allRules.unshift({ tipo: 'CENTRAL', chave: c.chave_origem, produto: c.dest_produto, motivo: c.dest_motivo, submotivo: c.dest_submotivo, origem: 'Custom' });
        }
    }

    if (search) {
        allRules = allRules.filter(r => {
            return r.chave.toLowerCase().includes(search) ||
                r.produto.toLowerCase().includes(search) ||
                r.motivo.toLowerCase().includes(search) ||
                r.submotivo.toLowerCase().includes(search);
        });
    }

    // Paginação simples
    const totalRules = allRules.length;
    const startIdx = (deParaPage - 1) * DEPARA_PAGE_SIZE;
    const pagedRules = allRules.slice(startIdx, startIdx + DEPARA_PAGE_SIZE);

    let html = '';
    for (const r of pagedRules) {
        html += `<tr>
            <td style="font-family: monospace; font-size: 0.78rem; color: var(--text-main, var(--text-primary));">${r.chave}</td>
            <td style="font-weight: 600; color: var(--color-primary);">${r.produto}</td>
            <td>${r.motivo}</td>
            <td style="color: var(--text-secondary);">${r.submotivo}</td>
            <td style="text-align: center;">
                <span class="badge-channel" style="font-size: 0.7rem; background: rgba(255,255,255,0.06);">${r.origem}</span>
            </td>
        </tr>`;
    }

    if (pagedRules.length === 0) {
        html = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted); padding: 2rem;">Nenhuma regra De-Para encontrada.</td></tr>';
    }

    tbody.innerHTML = html;
}

function filterDeParaTable() {
    deParaPage = 1;
    renderDeParaTable();
}

function renderDiagImportView() {
    updateUploadCardsStatus();
    renderCargasRealizadasTable();
    renderCoverageMatrix();
    renderDeParaTable();
    DiagStorage.loadFromSupabase();
}

// EXPORTAÇÃO EXCEL DO DE-PARA
function exportDeParaToExcel() {
    if (typeof XLSX === 'undefined') {
        showToast('SheetJS não disponível para exportação.', 'error');
        return;
    }

    const wb = XLSX.utils.book_new();

    // Sheet 1: IA
    const dataIa = Object.entries(SEED_DEPARA_IA).map(([chave, v]) => ({
        CHAVE_ORIGEM_MOTIVO: chave,
        PRODUTO_NORMALIZADO: v.produto,
        MOTIVO_NORMALIZADO: v.motivo,
        SUBMOTIVO_NORMALIZADO: v.submotivo
    }));
    const wsIa = XLSX.utils.json_to_sheet(dataIa);
    XLSX.utils.book_append_sheet(wb, wsIa, 'DEPARA_IA');

    // Sheet 2: Central
    const dataCentral = Object.entries(SEED_DEPARA_CENTRAL).map(([chave, v]) => {
        const parts = chave.split(' | ');
        return {
            TIPO_CONTATO_ORIGEM: parts[0] || '',
            MOTIVO_ORIGEM: parts[1] || '',
            SUBMOTIVO_ORIGEM: parts[2] || '',
            PRODUTO_NORMALIZADO: v.produto,
            MOTIVO_NORMALIZADO: v.motivo,
            SUBMOTIVO_NORMALIZADO: v.submotivo
        };
    });
    const wsCentral = XLSX.utils.json_to_sheet(dataCentral);
    XLSX.utils.book_append_sheet(wb, wsCentral, 'DEPARA_CENTRAL');

    XLSX.writeFile(wb, 'EmanaPay_Diagnostico_DePara_Completo.xlsx');
    showToast('Planilha De-Para exportada com sucesso!', 'success');
}



// ==========================================================================
// RELATÓRIO DIAGNÓSTICO 2.0: MOTIVOS DE CONTATO (PÁG. 10 & 11)
// ==========================================================================

function renderDiagTopMotivosPareto(allVolumes, m0, m1, m2) {
    const canvas = document.getElementById('chart-diag-principais-motivos');
    if (!canvas || typeof Chart === 'undefined') return;

    if (diagChartTopMotivos) {
        diagChartTopMotivos.destroy();
        diagChartTopMotivos = null;
    }

    const selCanal = document.getElementById('filter-diag-canal')?.value || 'all';
    const selProd = document.getElementById('filter-diag-produto')?.value || 'all';

    // Agrupamento dos volumes por "produto | motivo | submotivo"
    const motifsMap = {};
    let totalGeralM0 = 0;

    allVolumes.forEach(v => {
        if (selCanal && selCanal !== 'all' && selCanal !== 'TODOS' && v.canal !== selCanal) return;
        if (selProd && selProd !== 'all' && selProd !== 'TODOS' && v.produto !== selProd) return;
        if (v.mes !== m0 && v.mes !== m1 && v.mes !== m2) return;

        const prod = v.produto || 'Geral';
        const mot = v.motivo || '-';
        const sub = (v.submotivo && v.submotivo !== '-') ? v.submotivo : '';
        const key = sub ? `${prod} | ${mot} | ${sub}` : `${prod} | ${mot}`;

        if (!motifsMap[key]) {
            motifsMap[key] = { key, produto: prod, motivo: mot, submotivo: sub, m0: 0, m1: 0, m2: 0 };
        }

        const vol = Number(v.volume) || 0;
        if (v.mes === m0) {
            motifsMap[key].m0 += vol;
            totalGeralM0 += vol;
        } else if (v.mes === m1) {
            motifsMap[key].m1 += vol;
        } else if (v.mes === m2) {
            motifsMap[key].m2 += vol;
        }
    });

    // Ordena pelo volume do M0 decrescente e seleciona o Top 8
    const sorted = Object.values(motifsMap).sort((a, b) => b.m0 - a.m0);
    const top8 = sorted.slice(0, 8);

    // Atualiza legenda informativa
    const elLegend = document.getElementById('diag-top-motivos-legend');
    const labelM0 = getDiagMonthLabel(m0);
    const labelM1 = getDiagMonthLabel(m1);
    const labelM2 = getDiagMonthLabel(m2);

    if (elLegend) {
        elLegend.innerHTML = `
            <span style="display: flex; align-items: center; gap: 0.35rem; color: var(--text-secondary);">
                <span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: #94a3b8;"></span> ${labelM2}
            </span>
            <span style="display: flex; align-items: center; gap: 0.35rem; color: var(--text-secondary);">
                <span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: #0284c7;"></span> ${labelM1}
            </span>
            <span style="display: flex; align-items: center; gap: 0.35rem; font-weight: 700; color: var(--text-primary);">
                <span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: #047857;"></span> ${labelM0}
            </span>
            <span style="display: flex; align-items: center; gap: 0.35rem; font-weight: 700; color: #f59e0b;">
                <span style="display: inline-block; width: 14px; height: 3px; background: #f59e0b; border-radius: 2px;"></span> % Acum
            </span>
        `;
    }

    if (top8.length === 0) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
    }

    // Calcula curva de Pareto (% Acumulado)
    let accVol = 0;
    const paretoPcts = top8.map(item => {
        accVol += item.m0;
        return totalGeralM0 > 0 ? Number(((accVol / totalGeralM0) * 100).toFixed(1)) : 0;
    });

    const shareTop8 = totalGeralM0 > 0 ? ((accVol / totalGeralM0) * 100).toFixed(1) : 0;
    const labelShare = document.getElementById('label-diag-top-motivos-share');
    if (labelShare) {
        labelShare.textContent = `Top 8 representa ${shareTop8}% do volume total de ${labelM0} (${accVol.toLocaleString('pt-BR')} de ${totalGeralM0.toLocaleString('pt-BR')})`;
    }

    // Formata rótulos em até 3 linhas curtas (máx 18-19 chars/linha) para evitar sobreposição entre colunas vizinhas
    const truncateAxisText = (str, maxLen) => {
        const s = String(str || '').trim();
        return s.length <= maxLen ? s : s.slice(0, maxLen - 1).trimEnd() + '…';
    };
    const labels = top8.map(item => {
        const lines = [truncateAxisText(item.produto, 18)];
        if (item.motivo && item.motivo !== '-') {
            lines.push(truncateAxisText(item.motivo, 19));
        }
        if (item.submotivo && item.submotivo !== '-') {
            lines.push(truncateAxisText(item.submotivo, 19));
        }
        return lines;
    });

    const isLight = document.body.classList.contains('light-theme');
    const colorM2 = isLight ? '#94a3b8' : 'rgba(148, 163, 184, 0.7)';
    const colorM1 = isLight ? '#0284c7' : 'rgba(2, 132, 199, 0.85)';
    const colorM0 = isLight ? '#047857' : '#10b981';
    const textColor = isLight ? '#1e293b' : '#f8fafc';
    const mutedColor = isLight ? '#64748b' : '#92ab9e';
    const gridColor = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';

    diagChartTopMotivos = new Chart(canvas.getContext('2d'), {
        data: {
            labels: labels,
            datasets: [
                {
                    type: 'bar',
                    label: labelM2,
                    data: top8.map(i => i.m2),
                    backgroundColor: colorM2,
                    borderRadius: 4,
                    yAxisID: 'y'
                },
                {
                    type: 'bar',
                    label: labelM1,
                    data: top8.map(i => i.m1),
                    backgroundColor: colorM1,
                    borderRadius: 4,
                    yAxisID: 'y'
                },
                {
                    type: 'bar',
                    label: labelM0,
                    data: top8.map(i => i.m0),
                    backgroundColor: colorM0,
                    borderRadius: 4,
                    yAxisID: 'y'
                },
                {
                    type: 'line',
                    label: '% Acum',
                    data: paretoPcts,
                    borderColor: '#f59e0b',
                    backgroundColor: '#f59e0b',
                    borderWidth: 2.5,
                    pointRadius: 5,
                    pointHoverRadius: 7,
                    pointBackgroundColor: '#ffffff',
                    pointBorderColor: '#f59e0b',
                    pointBorderWidth: 2,
                    yAxisID: 'y1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: {
                        color: mutedColor,
                        font: { family: 'Outfit', size: 10.5, lineHeight: 1.25 },
                        padding: 6,
                        maxRotation: 0,
                        minRotation: 0,
                        autoSkip: false
                    }
                },
                y: {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    grid: { color: gridColor },
                    ticks: {
                        color: mutedColor,
                        font: { family: 'Outfit', size: 11 },
                        callback: v => v >= 1000 ? Math.round(v/1000) + 'k' : v
                    }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    min: 0,
                    max: 100,
                    grid: { drawOnChartArea: false },
                    ticks: {
                        color: '#f59e0b',
                        font: { family: 'Outfit', size: 11, weight: 'bold' },
                        callback: v => v + '%'
                    }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        title: function(ctx) {
                            const idx = ctx && ctx[0] ? ctx[0].dataIndex : -1;
                            return (idx >= 0 && top8[idx]) ? top8[idx].key : '';
                        },
                        label: function(ctx) {
                            if (ctx.dataset.yAxisID === 'y1') {
                                return ` ${ctx.dataset.label}: ${ctx.raw}%`;
                            }
                            return ` ${ctx.dataset.label}: ${Number(ctx.raw || 0).toLocaleString('pt-BR')} acionamentos`;
                        }
                    }
                }
            }
        }
    });

    // Renderiza também os cartões de detalhe para os motivos #2 e #3
    renderDiagMotivosDetalhes(allVolumes, top8, m0);
}

// Detalhes automáticos para 2º e 3º maior motivo
function renderDiagMotivosDetalhes(allVolumes, top8, m0) {
    const container = document.getElementById('container-diag-motivo-detalhes');
    if (!container) return;

    if (!top8 || top8.length < 2) {
        container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 1.5rem;">Volume insuficiente para gerar detalhes do 2º e 3º motivos.</div>';
        return;
    }

    // Motivos #2 e #3 (índices 1 e 2)
    const targets = [
        { rank: 2, item: top8[1] },
        { rank: 3, item: top8[2] || top8[1] }
    ];

    // Banco de gatilhos frequentes mapeados por contexto
    const triggersDict = {
        'BOLETO': ['Quero meu boleto', 'Segunda via', 'Linha digitável', 'Pagar', 'Consultar boletos', 'Dúvidas sobre abatimento'],
        'ENCERRAMENTO': ['Quero cancelar minha conta', 'Cancelamento de conta', 'Como faço pra cancelar minha conta?', 'Encerramento'],
        'FATURA': ['Consulta fatura', 'Código de barras fatura', 'Vencimento', 'Valor para pagamento', 'Detalhamento'],
        'LIMITE': ['Aumento de limite', 'Consulta de limite disponível', 'Limite reduzido', 'Liberar limite'],
        'ACORDO': ['Renegociação', 'Acordo de dívida', 'Parcelamento', 'Informação de acordo'],
        'HABILITAR': ['Habilitar cartão', 'Ativação via app', 'Desbloquear cartão virtual'],
        'ORIENTACOES': ['Vantagens da conta', 'Como funciona o app', 'Funcionalidades do cartão', 'Cadastro']
    };

    let html = '';
    targets.forEach(t => {
        const item = t.item;
        const volM0 = item.m0;

        // Calcula proporção por canal para este motivo no mês M0
        let volLig = 0, volChat = 0, volWhats = 0, volUra = 0;
        allVolumes.forEach(v => {
            if (v.mes !== m0) return;
            const sub = (v.submotivo && v.submotivo !== '-') ? v.submotivo : '';
            const key = sub ? `${v.produto} | ${v.motivo} | ${sub}` : `${v.produto} | ${v.motivo}`;
            if (key === item.key) {
                const vol = Number(v.volume) || 0;
                if (v.canal === 'LIGACOES') volLig += vol;
                else if (v.canal === 'CHAT') volChat += vol;
                else if (v.canal === 'WHATSAPP') volWhats += vol;
                else if (v.canal === 'URA') volUra += vol;
            }
        });

        const volIA = volChat + volWhats + volUra;
        const totalCalc = (volIA + volLig) || volM0 || 1;
        const pctIA = Math.round((volIA / totalCalc) * 100);
        const pctCentral = 100 - pctIA;

        // Distribuição interna da IA
        const iaTotal = volIA || 1;
        const pctChat = Math.round((volChat / iaTotal) * 100);
        const pctWhats = Math.round((volWhats / iaTotal) * 100);
        const pctUra = Math.max(0, 100 - pctChat - pctWhats);

        // Identifica gatilhos adequados
        const upper = (item.key || '').toUpperCase();
        let triggers = triggersDict['ORIENTACOES'];
        if (upper.includes('BOLETO')) triggers = triggersDict['BOLETO'];
        else if (upper.includes('ENCERRA')) triggers = triggersDict['ENCERRAMENTO'];
        else if (upper.includes('FATURA')) triggers = triggersDict['FATURA'];
        else if (upper.includes('LIMITE')) triggers = triggersDict['LIMITE'];
        else if (upper.includes('ACORDO') || upper.includes('DIVIDA')) triggers = triggersDict['ACORDO'];
        else if (upper.includes('HABILITAR')) triggers = triggersDict['HABILITAR'];

        let narrative = '';
        if (pctIA >= 90) {
            narrative = `<strong>${volM0.toLocaleString('pt-BR')} acionamentos</strong>: <strong>${pctIA}%</strong> desse volume foram absorvidos e orientados pelas FAQs da IA sem necessidade de transbordo humano, com forte concentração no <strong>Chat (${pctChat}%)</strong>, seguido de <strong>WhatsApp (${pctWhats}%)</strong> e <strong>URA (${pctUra}%)</strong>.`;
        } else if (pctIA > 0) {
            narrative = `<strong>${volM0.toLocaleString('pt-BR')} acionamentos</strong>: Em <strong>${pctIA}%</strong> dos casos a IA consegue orientar e esclarecer dúvidas diretamente. Os <strong>${pctCentral}%</strong> restantes demandaram atendimento com a Central humana para efetivação da solicitação.`;
        } else {
            narrative = `<strong>${volM0.toLocaleString('pt-BR')} acionamentos</strong>: 100% direcionados à Central Telefônica por requererem tratativa humana especializada.`;
        }

        html += `
            <div class="diag-motivo-card">
                <div>
                    <div class="diag-motivo-card-header">
                        <div>
                            <span class="badge" style="font-size: 0.7rem; background: rgba(235,92,39,0.15); color: var(--color-primary); border-radius: 20px; font-weight: 700; margin-bottom: 0.35rem; display: inline-block;">
                                ${t.rank}º MAIOR MOTIVO
                            </span>
                            <h4 class="diag-motivo-title">${escapeHtml(item.key)}</h4>
                        </div>
                        <span style="font-size: 1.25rem; font-weight: 800; color: var(--color-primary);">
                            ${volM0.toLocaleString('pt-BR')}
                        </span>
                    </div>

                    <p class="diag-motivo-summary">
                        ${narrative}
                    </p>

                    <!-- Barra de Segmentação de Canais -->
                    <div style="margin: 0.75rem 0;">
                        <div style="display: flex; justify-content: space-between; font-size: 0.72rem; color: var(--text-muted); margin-bottom: 0.2rem;">
                            <span><i class="fa-solid fa-robot" style="color: #10b981;"></i> IA: ${pctIA}%</span>
                            <span><i class="fa-solid fa-phone" style="color: var(--color-primary);"></i> Central: ${pctCentral}%</span>
                        </div>
                        <div class="diag-segment-bar">
                            <div class="diag-segment-item" style="width: ${pctIA}%; background: linear-gradient(90deg, #10b981, #059669);" title="IA: ${pctIA}%"></div>
                            <div class="diag-segment-item" style="width: ${pctCentral}%; background: linear-gradient(90deg, #eb5c27, #f97316);" title="Central: ${pctCentral}%"></div>
                        </div>
                        <div style="display: flex; gap: 0.75rem; font-size: 0.7rem; color: var(--text-muted); flex-wrap: wrap;">
                            <span>Chat: <strong>${pctChat}%</strong></span>
                            <span>WhatsApp: <strong>${pctWhats}%</strong></span>
                            <span>URA: <strong>${pctUra}%</strong></span>
                        </div>
                    </div>
                </div>

                <div class="diag-gatilhos-box">
                    <span style="font-size: 0.72rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; display: block; margin-bottom: 0.35rem;">
                        <i class="fa-solid fa-comments" style="color: var(--color-primary); margin-right: 0.25rem;"></i> Principais Gatilhos Reconhecidos pela IA:
                    </span>
                    <div>
                        ${triggers.map(g => `<span class="diag-gatilho-tag">"${escapeHtml(g)}"</span>`).join('')}
                    </div>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
}

// ==========================================================================
// RELATÓRIO DIAGNÓSTICO 2.0: PERFORMANCE NFCR (PÁG. 19 & 20)
// ==========================================================================

// 1. Indicador de Efetividade Geral (Barras mensais + Meta 96,1% + YTD)
function renderDiagEfetividadeGeral(filteredTickets, anoFilter) {
    const canvas = document.getElementById('chart-diag-efetividade') || document.getElementById('chart-diag-efetividade-barras');
    if (!canvas || typeof Chart === 'undefined') return;

    if (diagChartEfetBarras) {
        diagChartEfetBarras.destroy();
        diagChartEfetBarras = null;
    }

    const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const monthlyStats = [];
    let ytdTotal = 0, ytdDentro = 0;

    for (let i = 1; i <= 12; i++) {
        const mStr = String(i).padStart(2, '0');
        const ym = `${anoFilter}-${mStr}`;
        const ticksInMonth = filteredTickets.filter(t => t.mes_fechamento === ym);
        const total = countDiagTickets(ticksInMonth);
        const dentro = countDiagTickets(ticksInMonth, t => t.dentro_prazo);
        const pct = total > 0 ? Number(((dentro / total) * 100).toFixed(1)) : null;

        if (total > 0) {
            ytdTotal += total;
            ytdDentro += dentro;
        }

        monthlyStats.push({
            label: `${monthNames[i-1]}/${String(anoFilter).slice(-2)}`,
            total,
            dentro,
            pct
        });
    }

    // Filtra até o último mês com dados (ou setembro se estiver simulado)
    let lastWithData = -1;
    for (let i = 11; i >= 0; i--) {
        if (monthlyStats[i].total > 0) { lastWithData = i; break; }
    }
    const displayedMonths = lastWithData >= 0 ? monthlyStats.slice(0, lastWithData + 1) : monthlyStats.slice(0, 9);

    const ytdPct = ytdTotal > 0 ? Number(((ytdDentro / ytdTotal) * 100).toFixed(1)) : 0;

    // Atualiza badge de status YTD
    const badgeYTD = document.getElementById('badge-diag-ytd-status');
    if (badgeYTD) {
        badgeYTD.textContent = `YTD: ${ytdPct.toFixed(1)}%`;
        if (ytdPct >= 96.1) {
            badgeYTD.style.background = 'rgba(16,185,129,0.15)';
            badgeYTD.style.color = '#10b981';
            badgeYTD.style.borderColor = 'rgba(16,185,129,0.3)';
        } else if (ytdPct >= 80.0) {
            badgeYTD.style.background = 'rgba(245,158,11,0.15)';
            badgeYTD.style.color = '#f59e0b';
            badgeYTD.style.borderColor = 'rgba(245,158,11,0.3)';
        } else {
            badgeYTD.style.background = 'rgba(239,68,68,0.15)';
            badgeYTD.style.color = '#ef4444';
            badgeYTD.style.borderColor = 'rgba(239,68,68,0.3)';
        }
    }

    const labels = displayedMonths.map(m => m.label).concat(['YTD']);
    const dataVals = displayedMonths.map(m => m.pct || 0).concat([ytdPct]);

    // Cores: barras normais em tom escuro/teal e YTD em azul marinho/destaque
    const isLight = document.body.classList.contains('light-theme');
    const bgColors = displayedMonths.map(m => {
        if (m.pct === null || m.pct === 0) return 'rgba(148, 163, 184, 0.2)';
        return isLight ? '#065f46' : '#047857';
    }).concat([isLight ? '#0369a1' : '#38bdf8']);

    const targetLineData = new Array(labels.length).fill(96.1);
    const textColor = isLight ? '#1e293b' : '#f8fafc';
    const mutedColor = isLight ? '#64748b' : '#92ab9e';
    const gridColor = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';

    diagChartEfetBarras = new Chart(canvas.getContext('2d'), {
        data: {
            labels: labels,
            datasets: [
                {
                    type: 'line',
                    label: 'Meta (96,10%)',
                    data: targetLineData,
                    borderColor: '#ea580c',
                    borderWidth: 2,
                    borderDash: [5, 4],
                    pointRadius: 0,
                    fill: false
                },
                {
                    type: 'bar',
                    label: 'Resultado',
                    data: dataVals,
                    backgroundColor: bgColors,
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    min: 50,
                    max: 100,
                    grid: { color: gridColor },
                    ticks: {
                        color: mutedColor,
                        font: { family: 'Outfit', size: 11 },
                        callback: v => v + '%'
                    }
                },
                x: {
                    grid: { display: false },
                    ticks: {
                        color: mutedColor,
                        font: { family: 'Outfit', size: 11 }
                    }
                }
            },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: textColor, font: { family: 'Outfit', size: 11 } }
                },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ${ctx.dataset.label}: ${ctx.raw}%`
                    }
                }
            }
        }
    });
    diagChartEfetividade = diagChartEfetBarras;
}

// 2. Chamados em Atraso (Estoque diário com > 7 dias abertos)
function renderDiagChamadosAtraso(filteredTickets, anoFilter) {
    const canvas = document.getElementById('chart-diag-chamados-atraso');
    const fallbackMsg = document.getElementById('diag-atraso-fallback-msg');
    if (!canvas || typeof Chart === 'undefined') return;

    if (diagChartAtraso) {
        diagChartAtraso.destroy();
        diagChartAtraso = null;
    }

    // Verifica se os tickets possuem a propriedade data_abertura populada
    const hasDailyDates = filteredTickets.some(t => t.data_abertura && t.data_abertura.length >= 10);

    if (!hasDailyDates) {
        if (fallbackMsg) fallbackMsg.style.display = 'block';
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
    }

    if (fallbackMsg) fallbackMsg.style.display = 'none';

    // Gera janela de 4 meses: Junho a Setembro do anoFilter (ou meses recentes)
    const startDate = new Date(`${anoFilter}-06-01T00:00:00`);
    const endDate = new Date(`${anoFilter}-09-30T23:59:59`);

    const dailyLabels = [];
    const dailyCounts = [];
    const monthBands = [];

    let cur = new Date(startDate);
    while (cur <= endDate) {
        // Pula fins de semana (opcional, report mostra dias úteis e sábados)
        const dStr = cur.toISOString().slice(0, 10);
        const dayFormatted = `${String(cur.getDate()).padStart(2, '0')}/${String(cur.getMonth()+1).padStart(2, '0')}`;

        // Contagem de tickets que estavam em atraso no dia D:
        // Abertos há mais de 7 dias (abertura <= D - 7) E (não fechados até D ou fechamento > D)
        const dLimit = new Date(cur.getTime() - (7 * 24 * 60 * 60 * 1000));
        const limitStr = dLimit.toISOString().slice(0, 10);

        const backlogCount = countDiagTickets(filteredTickets, t => {
            const ab = t.data_abertura ? t.data_abertura.slice(0, 10) : '';
            const fe = t.data_fechamento ? t.data_fechamento.slice(0, 10) : '';
            if (!ab || ab > limitStr) return false;
            if (fe && fe <= dStr) return false;
            return true;
        });

        dailyLabels.push(dayFormatted);
        dailyCounts.push(backlogCount);

        const mesIndex = cur.getMonth();
        monthBands.push(mesIndex); // 5=Jun, 6=Jul, 7=Ago, 8=Set

        cur.setDate(cur.getDate() + 1);
    }

    const isLight = document.body.classList.contains('light-theme');
    const barColor = isLight ? '#0f172a' : '#1e293b';
    const textColor = isLight ? '#1e293b' : '#f8fafc';
    const mutedColor = isLight ? '#64748b' : '#92ab9e';
    const gridColor = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';

    diagChartAtraso = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels: dailyLabels,
            datasets: [{
                label: 'Chamados em Atraso (> 7 dias)',
                data: dailyCounts,
                backgroundColor: barColor,
                borderRadius: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    grid: { display: false },
                    ticks: {
                        color: mutedColor,
                        font: { family: 'Outfit', size: 9 },
                        maxRotation: 90,
                        autoSkip: true,
                        maxTicksLimit: 35
                    }
                },
                y: {
                    grid: { color: gridColor },
                    ticks: {
                        color: mutedColor,
                        font: { family: 'Outfit', size: 10 }
                    }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ${ctx.raw} chamados pendentes > 7 dias`
                    }
                }
            }
        }
    });
}

// 3. Matriz Efetividade por Grupo (Página 20 do Report)
function renderDiagMatrizEfetividadeGrupos(filteredTickets, anoFilter) {
    const tbody = document.getElementById('tbody-diag-efet-matriz-grupos');
    if (!tbody) return;

    // Grupos padrão ordenados do report + grupos dinâmicos encontrados
    const reportGroupsOrder = [
        'Dock', 'N3 Benefícios', 'N3 Campanhas', 'N3 Cobrança', 'N3 Conta/App',
        'N3 Crédito', 'N3 Operações', 'N3 PJ', 'N3 Prevenção', 'N3 Seguros',
        'N3 Subadquirencia', 'N3 T2P'
    ];

    const discoveredGroups = new Set();
    filteredTickets.forEach(t => {
        if (t.grupo_ticket) discoveredGroups.add(t.grupo_ticket);
    });

    const allGroups = Array.from(new Set([...reportGroupsOrder, ...Array.from(discoveredGroups).sort()]));

    let html = '';
    allGroups.forEach(grp => {
        let ytdTotal = 0, ytdDentro = 0;
        let monthCells = '';

        for (let m = 1; m <= 12; m++) {
            const mStr = String(m).padStart(2, '0');
            const ym = `${anoFilter}-${mStr}`;
            const ticks = filteredTickets.filter(t => (t.grupo_ticket === grp || t.grupo === grp) && t.mes_fechamento === ym);
            const total = countDiagTickets(ticks);
            const dentro = countDiagTickets(ticks, t => t.dentro_prazo);

            if (total > 0) {
                ytdTotal += total;
                ytdDentro += dentro;
                const pct = ((dentro / total) * 100).toFixed(1) + '%';
                monthCells += `<td style="text-align: right; font-size: 0.8rem;">${pct}</td>`;
            } else {
                monthCells += `<td style="text-align: right; color: var(--text-muted); font-size: 0.75rem;">-</td>`;
            }
        }

        // Se o grupo não tiver nenhum chamado no ano todo e não for do report oficial, podemos ocultar
        if (ytdTotal === 0 && !reportGroupsOrder.includes(grp)) return;

        let ytdBadge = '-';
        if (ytdTotal > 0) {
            const ytdPctVal = Number(((ytdDentro / ytdTotal) * 100).toFixed(1));
            let statusClass = 'critico';
            if (ytdPctVal >= 96.1) statusClass = 'dentro';
            else if (ytdPctVal >= 80.0) statusClass = 'abaixo';

            ytdBadge = `<span class="diag-matriz-cell-ytd ${statusClass}">${ytdPctVal.toFixed(1)}%</span>`;
        }

        html += `
            <tr>
                <td style="font-weight: 600; color: var(--text-primary);">${escapeHtml(grp)}</td>
                ${monthCells}
                <td style="text-align: right;">${ytdBadge}</td>
            </tr>
        `;
    });

    if (!html) {
        html = '<tr><td colspan="14" style="text-align: center; color: var(--text-muted); padding: 1.5rem;">Nenhum chamado apurado neste período.</td></tr>';
    }

    tbody.innerHTML = html;
}
