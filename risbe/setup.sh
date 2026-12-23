#!/bin/bash
# What SOVA needs to show DXF and DWG drawings: a small Python environment of its own (/opt/sova/risbe-env).
# install.sh and update.sh run it. Without it SOVA works too, only DXF and DWG are not shown.
set -uo pipefail
ENV=/opt/sova/risbe-env; WANT=1.4.5
if [ "$($ENV/bin/python -c 'import ezdxf, ezdxf.addons.drawing.svg; print(ezdxf.__version__)' 2>/dev/null)" = "$WANT" ]; then echo "bralnik risb je že nameščen"; exit 0; fi
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1
if apt-get install -y -q python3-venv fonts-dejavu-core fonts-liberation >/dev/null && rm -rf $ENV && python3 -m venv $ENV && $ENV/bin/pip install -q --disable-pip-version-check "ezdxf==$WANT" "pillow>=11,<13" && $ENV/bin/python -c "import ezdxf.addons.drawing.svg"; then
  echo "bralnik risb je nameščen"
else
  echo "OPOZORILO: bralnik risb ni nameščen, zato risb DXF in DWG ne bo mogoče odpreti. Vse drugo dela. Poskusi pozneje:  sudo bash /opt/sova/risbe/setup.sh"
fi
