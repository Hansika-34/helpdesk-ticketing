<template>
  <div class="p-4 border rounded shadow-sm bg-white">
    <h3 class="font-semibold mb-2">{{ chartData.title }}</h3>
    <p class="text-sm text-gray-500 mb-4">{{ chartData.subtitle }}</p>

    <div v-if="chartData.type === 'pie'">
      <div v-for="item in chartData.data" :key="item[chartData.categoryColumn]" class="mb-1">
        {{ item[chartData.categoryColumn] }} : {{ item[chartData.valueColumn] }}
      </div>
    </div>

    <div v-else-if="chartData.type === 'axis'">
      <div v-for="seriesItem in chartData.series" :key="seriesItem.name">
        <strong>{{ seriesItem.name }}:</strong>
        <span v-for="dataPoint in chartData.data" :key="dataPoint[chartData.xAxis.key]">
          {{ dataPoint[seriesItem.name] }},
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
const props = defineProps({
  chartData: Object,
});
</script>

<style scoped></style>