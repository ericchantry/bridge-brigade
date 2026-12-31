#!/usr/bin/env bash
# Tests the updater on any computer with Java 17+. No phone needed.
set -e; cd "$(dirname "$0")/.."; d=$(mktemp -d)
javac -d $d android/src/com/ericchantry/bridgebrigade/Updater.java test/UpdaterTest.java
java -cp $d com.ericchantry.bridgebrigade.UpdaterTest; rm -rf $d
