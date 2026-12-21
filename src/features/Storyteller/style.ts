import { createStaticStyles } from 'antd-style';

export const styles = createStaticStyles(({ css, cssVar }) => ({
  card: css`
    overflow: hidden;
    border: 1px solid ${cssVar.colorBorderSecondary};
    border-radius: ${cssVar.borderRadiusLG};
    background: ${cssVar.colorBgContainer};
  `,
  cards: css`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 16px;
  `,
  content: css`
    width: 100%;
    max-width: 1120px;
    margin-inline: auto;
    padding: 24px;

    @media (width < 640px) {
      padding: 16px;
    }
  `,
  editor: css`
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) 380px;

    min-height: 0;

    @media (width < 1100px) {
      overflow-y: auto;
      display: block;
    }
  `,
  field: css`
    display: flex;
    flex-direction: column;
    gap: 8px;
  `,
  film: css`
    scrollbar-width: thin;
    overflow-x: auto;
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: stretch;

    padding: 4px;
  `,
  filmItem: css`
    cursor: pointer;

    overflow: hidden;
    flex: 0 0 132px;

    padding: 0;
    border: 1px solid ${cssVar.colorBorderSecondary};
    border-radius: ${cssVar.borderRadius};

    font: inherit;
    color: inherit;
    text-align: start;

    background: ${cssVar.colorBgContainer};

    &:hover {
      border-color: ${cssVar.colorBorder};
    }

    &:focus-visible {
      outline: 2px solid ${cssVar.colorPrimary};
      outline-offset: 2px;
    }

    &[aria-pressed='true'] {
      border-color: ${cssVar.colorPrimary};
      box-shadow: 0 0 0 1px ${cssVar.colorPrimary};
    }
  `,
  label: css`
    font-size: 12px;
    color: ${cssVar.colorTextSecondary};
  `,
  media: css`
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  `,
  panel: css`
    overflow-y: auto;
    border-inline-start: 1px solid ${cssVar.colorBorderSecondary};

    @media (width < 1100px) {
      overflow-y: visible;
      border-block-start: 1px solid ${cssVar.colorBorderSecondary};
      border-inline-start: 0;
    }
  `,
  photo: css`
    cursor: pointer;

    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;

    width: 100%;
    height: 220px;
    border: 1px dashed ${cssVar.colorBorder};
    border-radius: ${cssVar.borderRadiusLG};

    font: inherit;
    color: ${cssVar.colorTextSecondary};

    background: ${cssVar.colorFillQuaternary};

    &:hover,
    &[data-over='true'] {
      border-color: ${cssVar.colorPrimary};
    }

    &:focus-visible {
      outline: 2px solid ${cssVar.colorPrimary};
      outline-offset: 2px;
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
  `,
  scroll: css`
    overflow-y: auto;
    flex: 1;
    min-height: 0;
  `,
  stage: css`
    position: relative;

    overflow: hidden;

    max-width: 100%;
    max-height: 100%;
    margin: auto;
    border-radius: ${cssVar.borderRadiusLG};

    /* A video canvas is black in both themes. */
    background: #000;

    > * {
      position: absolute;
    }
  `,
  stageArea: css`
    container-type: size;
    display: flex;
    flex: 1;
    min-height: 280px;

    @media (width < 1100px) {
      flex: none;
      height: clamp(220px, 56vw, 420px);
      min-height: 0;
    }
  `,
  take: css`
    cursor: pointer;

    position: relative;

    overflow: hidden;

    width: 84px;
    height: 56px;
    padding: 0;
    border: 1px solid ${cssVar.colorBorderSecondary};
    border-radius: ${cssVar.borderRadius};

    background: ${cssVar.colorFillQuaternary};

    &:disabled {
      cursor: not-allowed;
    }

    &:focus-visible {
      outline: 2px solid ${cssVar.colorPrimary};
      outline-offset: 2px;
    }

    &[aria-pressed='true'] {
      border-color: ${cssVar.colorPrimary};
      box-shadow: 0 0 0 1px ${cssVar.colorPrimary};
    }
  `,
  thumb: css`
    position: relative;
    overflow: hidden;
    background: ${cssVar.colorFillQuaternary};
  `,
  work: css`
    display: flex;
    flex-direction: column;
    gap: 12px;

    min-width: 0;
    min-height: 0;
    padding: 16px;
  `,
}));
