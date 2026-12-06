import { useId } from 'react';
import cyberCityUrl from '../assets/themes/cyberpunk-city.svg';
import steampunkClockworkUrl from '../assets/themes/steampunk-clockwork.svg';
import type { VisualTheme } from '../types';
import { Icon } from './Icon';

type FeatureTheme = Exclude<VisualTheme, 'default'>;

const CYBER_MOTTOS = [
  'LEARN · SYNC · ASCEND',
  'KNOWLEDGE IS THE NEW NEON',
  '连接知识，点亮夜城',
  'NO SLEEP // JUST FOCUS',
  '在数据洪流里保持专注',
  '今日份的专注已上线',
];

const STEAM_MOTTOS = [
  '精益求精',
  '齿轮不停，求知不止',
  '蒸汽驱动，好奇领航',
  '把每一次练习都打磨到毫米',
  'AETHER ACADEMY · 1887',
  '慢工出细活',
];

export function ThemeAppBarMark({ theme }: { theme: VisualTheme }) {
  if (theme === 'default') return null;

  if (theme === 'cyberpunk') {
    return (
      <div className="app-bar-theme-mark is-cyberpunk" aria-hidden="true">
        <span className="app-bar-theme-led" />
        <Icon name="memory" size={15} />
        <span>LINK://STUDY</span>
        <small>ONLINE</small>
      </div>
    );
  }

  return (
    <div className="app-bar-theme-mark is-steampunk" aria-hidden="true">
      <Icon name="settings" size={15} />
      <span>AETHER ACADEMY</span>
      <small>EST. 1887</small>
    </div>
  );
}

export function ThemeShowcaseDecor({ theme }: { theme: VisualTheme }) {
  if (theme === 'cyberpunk') {
    return (
      <>
        <span className="theme-showcase-cyber-grid" />
        <span className="theme-showcase-cyber-sun" />
        <img
          className="theme-showcase-theme-art is-cyberpunk"
          src={cyberCityUrl}
          alt=""
          draggable={false}
        />
        <span className="theme-showcase-hud">
          <i />
          SYS // READY
        </span>
      </>
    );
  }

  if (theme === 'steampunk') {
    return (
      <>
        <span className="theme-showcase-steam-halo" />
        <span className="theme-showcase-steam-rule" />
        <img
          className="theme-showcase-theme-art is-steampunk"
          src={steampunkClockworkUrl}
          alt=""
          draggable={false}
        />
        <span className="theme-showcase-pressure">
          <small>PRESSURE</small>
          <strong>28 PSI</strong>
        </span>
      </>
    );
  }

  return (
    <>
      <span className="theme-showcase-orb theme-showcase-orb-a" />
      <span className="theme-showcase-orb theme-showcase-orb-b" />
      <span className="theme-showcase-orb theme-showcase-orb-c" />
    </>
  );
}

export function ThemeHomeBand({
  theme,
  onOpenThemes,
}: {
  theme: FeatureTheme;
  onOpenThemes?: () => void;
}) {
  const titleId = useId();
  const cyber = theme === 'cyberpunk';

  return (
    <section
      className={`theme-home-band is-${theme}`}
      aria-labelledby={titleId}
    >
      <span className="theme-band-grid" aria-hidden="true" />
      <span className="theme-band-scan" aria-hidden="true" />
      <div className="theme-band-copy">
        <span className="theme-band-kicker">
          <i aria-hidden="true" />
          {cyber ? 'NEON STUDY PROTOCOL · 2088' : 'AETHER ACADEMY · EST. 1887'}
        </span>
        <h2 id={titleId}>
          {cyber ? '把学习，接上未来。' : '让每一枚齿轮，都精确咬合。'}
        </h2>
        <p>
          {cyber
            ? '霓虹穿过夜城，数据在指尖流动。把注意力交给眼前这一页，让每一次复盘都成为下一次升级的接口。'
            : '黄铜记录时间，蒸汽驱动好奇。把复杂的知识拆成齿轮，耐心校准，慢慢咬合，学习就会稳定地向前转动。'}
        </p>

        {cyber ? (
          <div className="theme-band-readout" aria-label="赛博朋克主题状态">
            <span>
              <small>SYNC</small>
              <strong>99.9%</strong>
            </span>
            <span>
              <small>FOCUS</small>
              <strong>MAX</strong>
            </span>
            <span>
              <small>MODE</small>
              <strong>STUDY</strong>
            </span>
          </div>
        ) : (
          <div className="theme-band-readout is-steampunk" aria-label="蒸汽朋克主题状态">
            <span className="theme-band-mini-gauge" aria-hidden="true">
              <i />
            </span>
            <span>
              <small>PRESSURE</small>
              <strong>28 PSI</strong>
            </span>
            <span>
              <small>GEAR RATIO</small>
              <strong>1 : 8</strong>
            </span>
          </div>
        )}

        {onOpenThemes ? (
          <button type="button" className="theme-band-link" onClick={onOpenThemes}>
            {cyber ? '进入主题终端' : '走进主题工坊'}
            <Icon name="arrow_forward" size={15} />
          </button>
        ) : null}
      </div>

      <div className="theme-band-art" aria-hidden={false}>
        <img
          src={cyber ? cyberCityUrl : steampunkClockworkUrl}
          alt={cyber ? '霓虹夜城天际线与数字网格插画' : '黄铜齿轮、压力表与蒸汽机械插画'}
          draggable={false}
        />
        {cyber ? (
          <>
            <span className="theme-band-art-badge">NEO//LEARN</span>
            <span className="theme-band-art-coords">31.23°N / 121.47°E</span>
          </>
        ) : (
          <span className="theme-band-art-plate">
            <small>NO. 1887</small>
            <strong>AETHER</strong>
          </span>
        )}
      </div>
    </section>
  );
}

export function ThemeElements({ theme }: { theme: FeatureTheme }) {
  const cyber = theme === 'cyberpunk';

  return (
    <>
      <section className={`theme-elements is-${theme}`} aria-labelledby="theme-elements-title">
        <header className="theme-elements-head">
          <div>
            <span className="section-eyebrow">
              {cyber ? '视觉元素 // VISUAL ELEMENTS' : '工坊细节 // ATELIER DETAILS'}
            </span>
            <h2 id="theme-elements-title">
              {cyber ? '把夜城霓虹带进学习空间' : '让黄铜与齿轮，成为学习的节拍器'}
            </h2>
          </div>
          <p>
            {cyber
              ? '从透视网格、HUD 仪表到故障艺术，界面像一座会呼吸的夜城，提醒你保持连接，也保持专注。'
              : '从齿轮、压力表到老车票，每一处细节都来自旧时代的工坊，让学习多一点耐心、秩序和手作的温度。'}
          </p>
        </header>

        <div className="theme-elements-grid">
          {cyber ? (
            <>
              <article className="theme-element-card">
                <div className="theme-element-visual is-cyber-grid">
                  <span className="cyber-grid-sun" aria-hidden="true" />
                  <span className="cyber-grid-horizon" aria-hidden="true" />
                  <strong>NEURAL<br />GRID</strong>
                </div>
                <div className="theme-element-copy">
                  <span>01 · 霓虹网格</span>
                  <h3>夜城的秩序</h3>
                  <p>透视网格向地平线收束，把纷乱的信息整理成清晰的方向。</p>
                </div>
              </article>

              <article className="theme-element-card">
                <div className="theme-element-visual is-cyber-hud">
                  <span className="cyber-hud-ring">
                    <i aria-hidden="true" />
                    <strong>99.9</strong>
                    <small>SYNC</small>
                  </span>
                  <span className="cyber-hud-lines" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
                <div className="theme-element-copy">
                  <span>02 · HUD 仪表</span>
                  <h3>状态一目了然</h3>
                  <p>像终端一样读取专注度、进度和下一步动作，减少犹豫。</p>
                </div>
              </article>

              <article className="theme-element-card">
                <div className="theme-element-visual is-cyber-glitch">
                  <span className="cyber-glitch-word" data-text="ASCEND">ASCEND</span>
                  <span className="cyber-glitch-caption">LEARN · SYNC · REPEAT</span>
                  <span className="cyber-glitch-scan" aria-hidden="true" />
                </div>
                <div className="theme-element-copy">
                  <span>03 · 故障艺术</span>
                  <h3>在噪点里前进</h3>
                  <p>细微的错位与扫描线，是夜城的心跳，也是不断升级的暗号。</p>
                </div>
              </article>
            </>
          ) : (
            <>
              <article className="theme-element-card">
                <div className="theme-element-visual is-steam-gears">
                  <img
                    src={steampunkClockworkUrl}
                    alt="黄铜齿轮机械插画"
                    draggable={false}
                  />
                </div>
                <div className="theme-element-copy">
                  <span>01 · 黄铜齿轮</span>
                  <h3>时间的咬合</h3>
                  <p>大齿轮带动小齿轮，复杂的目标被拆成一段段可以完成的转动。</p>
                </div>
              </article>

              <article className="theme-element-card">
                <div className="theme-element-visual is-steam-gauge">
                  <span className="steam-gauge-dial">
                    <i aria-hidden="true" />
                    <strong>28</strong>
                    <small>PSI</small>
                  </span>
                  <span className="steam-gauge-caption">STEADY / READY</span>
                </div>
                <div className="theme-element-copy">
                  <span>02 · 压力表</span>
                  <h3>张弛有度</h3>
                  <p>努力需要压力，也需要释放。把节奏调稳，才能走得更远。</p>
                </div>
              </article>

              <article className="theme-element-card">
                <div className="theme-element-visual is-steam-ticket">
                  <div className="steam-ticket">
                    <span>MILEARN AETHER LINE</span>
                    <strong>ADMIT ONE</strong>
                    <small>NO. 1887 · FIRST CLASS</small>
                  </div>
                </div>
                <div className="theme-element-copy">
                  <span>03 · 老车票</span>
                  <h3>继续出发</h3>
                  <p>每完成一次复盘，就为下一段旅程盖一枚票根，记录去过的地方。</p>
                </div>
              </article>
            </>
          )}
        </div>
      </section>

      <div className={`theme-motto-strip is-${theme}`} role="note" aria-label="主题标语">
        <span className="theme-motto-strip-lead">
          <Icon name={cyber ? 'memory' : 'settings'} size={24} />
        </span>
        <div
          className="theme-motto-strip-track"
          tabIndex={0}
          aria-label="主题标语，可横向滚动查看"
        >
          {(cyber ? CYBER_MOTTOS : STEAM_MOTTOS).map((motto) => (
            <span className="theme-motto-strip-item" key={motto}>
              <i aria-hidden="true">{cyber ? '◆' : '✦'}</i>
              {motto}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
