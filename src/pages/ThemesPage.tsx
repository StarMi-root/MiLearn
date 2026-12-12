import { useApp } from '../store/AppStore';
import { PageHeader } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { ThemeElements, ThemeShowcaseDecor } from '../components/VisualThemeArt';
import type { ThemeMode, VisualTheme } from '../types';

const VISUAL_THEMES: {
  id: VisualTheme;
  title: string;
  subtitle: string;
  description: string;
  tags: string[];
  icon: string;
  filled: boolean;
}[] = [
  {
    id: 'default',
    title: '默认',
    subtitle: '轻盈、清晰、专注',
    description: '沿用现在的 Material 3 Expressive 视觉：柔和的蓝紫层次、圆润组件和清楚的阅读节奏。',
    tags: ['蓝白基调', '柔和圆角', '日常耐看'],
    icon: 'palette',
    filled: false,
  },
  {
    id: 'cyberpunk',
    title: '赛博朋克',
    subtitle: '霓虹夜城 · 未来终端',
    description:
      '用深夜蓝紫、霓虹粉青、透视网格和 HUD 仪表，把学习空间变成一座属于你的未来夜城：保持连接，也保持专注。',
    tags: ['霓虹蓝紫', 'HUD 界面', '故障艺术'],
    icon: 'bolt',
    filled: true,
  },
  {
    id: 'steampunk',
    title: '蒸汽朋克',
    subtitle: '黄铜机械 · 维多利亚工坊',
    description:
      '以黄铜齿轮、压力表、羊皮纸和旧车票为灵感，用铜金色与深皮革色，营造一间耐心、秩序与好奇心并存的机械工坊。',
    tags: ['黄铜齿轮', '羊皮纸', '发条机械'],
    icon: 'settings',
    filled: false,
  },
];

const DISPLAY_MODES: { id: ThemeMode; label: string; icon: string; description: string }[] = [
  { id: 'system', label: '跟随系统', icon: 'brightness_auto', description: '随设备自动切换' },
  { id: 'light', label: '浅色', icon: 'light_mode', description: '明亮清爽' },
  { id: 'dark', label: '深色', icon: 'dark_mode', description: '夜间护眼' },
];

const DEFAULT_TAGS = ['柔和层次', '圆润组件', '清晰专注'];

const SHOWCASE: Record<
  VisualTheme,
  {
    kicker: string;
    title: string;
    description: string;
    tags: string[];
    sealIcon: string;
    sealLabel: string;
  }
> = {
  default: {
    kicker: 'MATERIAL 3 · EXPRESSIVE',
    title: '清晰、轻快、专注',
    description:
      '熟悉的 MiLearn 视觉：柔和的色彩层次、圆润的组件与明确的重点，把注意力留给学习本身。',
    tags: DEFAULT_TAGS,
    sealIcon: 'auto_awesome',
    sealLabel: 'M3',
  },
  cyberpunk: {
    kicker: 'NIGHT CITY · STUDY PROTOCOL',
    title: '把学习接上未来',
    description:
      '霓虹穿过夜城，数据在指尖流动。把每一次记录、复盘和提问，都变成升级自己的一个接口。',
    tags: ['霓虹蓝紫', 'HUD 仪表', '故障艺术'],
    sealIcon: 'memory',
    sealLabel: '2088',
  },
  steampunk: {
    kicker: 'AETHER ACADEMY · EST. 1887',
    title: '让知识像齿轮一样咬合',
    description:
      '黄铜记录时间，蒸汽驱动好奇。把复杂的知识拆成齿轮，耐心校准，慢慢咬合，学习就会稳定地向前转动。',
    tags: ['黄铜齿轮', '羊皮纸', '压力表'],
    sealIcon: 'settings',
    sealLabel: '1887',
  },
};

function ThemePreview({ theme }: { theme: VisualTheme }) {
  if (theme === 'cyberpunk') {
    return (
      <div className="theme-preview theme-preview-cyberpunk" aria-hidden="true">
        <span className="theme-preview-cyber-sky" />
        <span className="theme-preview-cyber-sun" />
        <span className="theme-preview-cyber-grid" />
        <div className="theme-preview-cyber-bar">
          <span>NEO//MIL</span>
          <i>ONLINE</i>
        </div>
        <div className="theme-preview-cyber-copy">
          <small>STUDY PROTOCOL</small>
          <strong>
            SYNC
            <br />
            <em>未来</em>
          </strong>
          <span>LEARN · FOCUS · ASCEND</span>
        </div>
        <div className="theme-preview-cyber-bars" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <span className="theme-preview-cyber-frame" />
      </div>
    );
  }

  if (theme === 'steampunk') {
    return (
      <div className="theme-preview theme-preview-steampunk" aria-hidden="true">
        <span className="theme-preview-steam-glow" />
        <div className="theme-preview-steam-frame">
          <span className="theme-preview-steam-gear">
            <Icon name="settings" size={38} />
          </span>
          <div className="theme-preview-steam-copy">
            <span>AETHER ACADEMY</span>
            <strong>蒸汽研习社</strong>
            <i />
            <small>GEARS · STEAM · CURIOSITY</small>
          </div>
          <span className="theme-preview-steam-stamp">1887</span>
        </div>
        <span className="theme-preview-steam-rivets" />
      </div>
    );
  }

  return (
    <div className="theme-preview theme-preview-default" aria-hidden="true">
      <div className="theme-preview-default-rail">
        <span />
        <span className="is-active" />
        <span />
        <span />
      </div>
      <div className="theme-preview-default-main">
        <span className="theme-preview-default-eyebrow">成绩分析</span>
        <strong className="theme-preview-default-title">看清每一次进步</strong>
        <div className="theme-preview-default-chart">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="theme-preview-default-tags">
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}

export function ThemesPage() {
  const app = useApp();
  const current = app.settings.visualTheme;
  const currentTheme = VISUAL_THEMES.find((theme) => theme.id === current) ?? VISUAL_THEMES[0];
  const showcase = SHOWCASE[current] ?? SHOWCASE.default;

  const selectTheme = async (theme: VisualTheme) => {
    if (theme === current) return;
    const option = VISUAL_THEMES.find((item) => item.id === theme);
    await app.updateSettings({ visualTheme: theme });
    app.notify(`已切换为「${option?.title ?? '默认'}」主题`, 'success');
  };

  const selectDisplayMode = async (mode: ThemeMode) => {
    if (mode === app.settings.themeMode) return;
    await app.updateSettings({ themeMode: mode });
  };

  return (
    <div className="page themes-page">
      <PageHeader
        eyebrow="主题"
        title="换一种方式看见学习"
        description="在默认、赛博朋克与蒸汽朋克之间切换，视觉主题与明暗模式相互独立，选择会立即生效并随设置保存；登录后也会同步到你的后端。"
        actions={
          <div className="theme-current-pill">
            <Icon name="check_circle" size={16} filled />
            <span>当前</span>
            <strong>{currentTheme.title}</strong>
          </div>
        }
      />

      <section className="theme-choice-grid" role="radiogroup" aria-label="选择视觉主题">
        {VISUAL_THEMES.map((theme) => {
          const selected = current === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`theme-choice ${selected ? 'is-selected' : ''}`.trim()}
              onClick={() => void selectTheme(theme.id)}
            >
              <ThemePreview theme={theme.id} />
              <div className="theme-choice-body">
                <span className="theme-choice-subtitle">
                  <Icon name={theme.icon} size={15} filled={theme.filled} />
                  {theme.subtitle}
                </span>
                <div className="theme-choice-heading">
                  <h3>{theme.title}</h3>
                  {selected ? (
                    <span className="theme-choice-active">
                      <Icon name="check" size={14} />
                      使用中
                    </span>
                  ) : (
                    <span className="theme-choice-pick">选择</span>
                  )}
                </div>
                <p>{theme.description}</p>
                <div className="theme-choice-tags">
                  {theme.tags.map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      <section
        className={`theme-showcase is-${current}`}
        aria-labelledby="theme-showcase-title"
      >
        <div className="theme-showcase-art" aria-hidden="true">
          <ThemeShowcaseDecor theme={current} />
        </div>
        <div className="theme-showcase-copy">
          <span className="theme-showcase-kicker">{showcase.kicker}</span>
          <h2 id="theme-showcase-title">{showcase.title}</h2>
          <p>{showcase.description}</p>
          <div className="theme-showcase-tags">
            {showcase.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </div>
        <div className="theme-showcase-seal" aria-hidden="true">
          <Icon name={showcase.sealIcon} size={28} filled={current === 'cyberpunk'} />
          <span>{showcase.sealLabel}</span>
        </div>
      </section>

      {current !== 'default' ? <ThemeElements theme={current} /> : null}

      <div className="theme-extra-grid">
        <section className="card theme-display-card">
          <div className="settings-card-head">
            <span className="settings-icon tone-secondary">
              <Icon name="brightness_6" size={21} />
            </span>
            <div>
              <h3>明暗模式</h3>
              <p>选择界面亮度，和视觉主题自由组合。</p>
            </div>
          </div>
          <div className="theme-display-options" role="radiogroup" aria-label="明暗模式">
            {DISPLAY_MODES.map((mode) => {
              const selected = app.settings.themeMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`theme-display-option ${selected ? 'is-selected' : ''}`.trim()}
                  onClick={() => void selectDisplayMode(mode.id)}
                >
                  <Icon name={mode.icon} size={19} filled={selected} />
                  <span>
                    <strong>{mode.label}</strong>
                    <small>{mode.description}</small>
                  </span>
                  {selected ? <Icon name="check" size={16} className="theme-display-check" /> : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className="card theme-notes-card">
          <div className="settings-card-head">
            <span className="settings-icon tone-tertiary">
              <Icon name="info" size={21} filled />
            </span>
            <div>
              <h3>关于主题</h3>
              <p>只改变外观，不改变你的考试、资料与对话。</p>
            </div>
          </div>
          <ul className="theme-notes">
            <li>
              <Icon name="save" size={18} />
              <span>选择会自动保存在本机，也会随 JSON 备份一起迁移。</span>
            </li>
            <li>
              <Icon name="contrast" size={18} />
              <span>视觉主题与浅色、深色模式互相独立，可以自由搭配。</span>
            </li>
            <li>
              <Icon name="image" size={18} />
              <span>
                赛博朋克夜城与蒸汽朋克机械使用项目内 SVG，网格、HUD、齿轮和压力表由 CSS 绘制，不加载外部图片。
              </span>
            </li>
          </ul>
          <button
            type="button"
            className="text-link theme-settings-link"
            onClick={() => app.navigate('settings')}
          >
            打开更多设置
            <Icon name="arrow_forward" size={15} />
          </button>
        </section>
      </div>
    </div>
  );
}
