import ElasticSlider from '../ElasticSlider/ElasticSlider'
import { MutedIcon, VolumeIcon, VolumeLowIcon } from '../Icons/Icons'
import './SideVolume.css'

type Props = {
  /** Volume do controle (0 a 1). */
  volume: number
  muted: boolean
  onVolume: (value: number) => void
}

/**
 * Volume na lateral direita da tela (só no computador), no estilo do Elastic
 * Slider do React Bits: uma barra vertical fina que engrossa quando você chega
 * perto e "estica" como elástico quando passa do fim.
 */
export function SideVolume({ volume, muted, onVolume }: Props) {
  const value = muted ? 0 : Math.round(volume * 100)
  return (
    <div className="side-volume">
      <ElasticSlider
        orientation="vertical"
        value={value}
        startingValue={0}
        maxValue={100}
        onChange={(v) => onVolume(v / 100)}
        leftIcon={value === 0 ? <MutedIcon size={16} /> : <VolumeLowIcon size={16} />}
        rightIcon={<VolumeIcon size={16} />}
        valuePosition="none"
        thickness={4}
        activeThickness={10}
        restOpacity={0.55}
        maxStretch={40}
        wheel
        trackColor="rgb(255 255 255 / 0.14)"
        rangeColor="rgb(255 255 255 / 0.85)"
        iconColor="rgb(255 255 255 / 0.7)"
        ariaLabel="Volume da música"
      />
    </div>
  )
}
